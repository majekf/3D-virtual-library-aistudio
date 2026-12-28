import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  LIGHTING_PALETTE,
  ROOM_BOUNDS,
  clampCameraInsideRoom,
  clampOrbitTargetInsideRoom,
  computeFireFlicker,
  dampValue,
  getCameraPreset,
  getQualityProfile,
  type CameraPresetId,
  type QualityTier,
} from './sceneConfig';
import { loadLibraryTextures, type LibraryTexturePack } from './textures';
import { loadPolyHavenModels, type LoadedModels } from './gltfLoader';
import { buildLibraryRoom, type AnimatedRig, type BookcaseHandle, type LibraryMaterials } from './geometryBuilders';
import {
  BookInteractionController,
  type ActiveBookInfo,
  type BookHoverTooltip,
} from './bookInteraction';
import {
  BOOKCASE_CONFIGS,
  type BookRecord,
  type BookcaseId,
  type ComputedBookSlot,
  type ExtraBookcaseId,
} from './bookModel';
import { buildLargeCatalogFixture } from './bookOperations';
import type { LibraryAudio } from './audio';
import { HalfResGTAOPass } from './gtaoPass';
import {
  bakeProbeGridIncremental,
  exportBakedLightingData,
  loadPrebakedLighting,
} from './bakedLighting';

export interface LibrarySceneCallbacks {
  onProgress?: (label: string, pct?: number) => void;
  onPresetChanged?: (preset: CameraPresetId) => void;
  onQualityChanged?: (tier: QualityTier) => void;
  onFpsUpdate?: (fps: number) => void;
  onWebGLContextLost?: () => void;
  onBookHoverChanged?: (tooltip: BookHoverTooltip | null) => void;
  onBookActiveChanged?: (info: ActiveBookInfo | null) => void;
  onCatalogChanged?: (books: BookRecord[]) => void;
  getCoverBlob?: (bookId: string) => Blob | undefined;
  onToast?: (message: string, tone?: 'info' | 'warning') => void;
  onReady?: (info: {
    isSoftwareGl: boolean;
    giBaked: boolean;
    loadedTextures: string[];
    loadedModels: string[];
    startupMs: number;
  }) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Subtle cinematic finish pass: fine film grain cut to 1/3 (0.004) + gentle edge vignette.
 */
const FilmFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainAmount: { value: 0.004 },
    uVignetteAmount: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainAmount;
    uniform float uVignetteAmount;
    varying vec2 vUv;

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      vec2 centered = vUv - 0.5;
      float dist = length(centered * vec2(1.12, 1.0));
      float vig = 1.0 - smoothstep(0.42, 0.92, dist) * uVignetteAmount;
      float grain = (hash(vUv * 920.0 + fract(uTime * 1.3)) - 0.5) * uGrainAmount;
      gl_FragColor = vec4(max(vec3(0.0), col.rgb * vig + grain), col.a);
    }
  `,
};

const _tmpTargetPos = new THREE.Vector3();
const _tmpTargetLook = new THREE.Vector3();

export class LibraryScene {
  private container: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private callbacks: LibrarySceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private texPack: LibraryTexturePack | null = null;
  private models: LoadedModels | null = null;
  private materials: LibraryMaterials | null = null;
  private rig: AnimatedRig | null = null;
  private roomGroup: THREE.Group | null = null;
  private bookcases: Map<BookcaseId, BookcaseHandle> | null = null;
  private activeBookcases: BookcaseId[] = ['left', 'right'];
  private addExtraBookcaseFn: ((id: ExtraBookcaseId) => BookcaseHandle) | null = null;
  private removeExtraBookcaseFn: ((id: ExtraBookcaseId) => void) | null = null;
  private refreshSpineAtlasFn: ((books: readonly BookRecord[]) => void) | null = null;
  private initialCatalog: { books: BookRecord[]; initialSlots: Map<string, ComputedBookSlot> } | null = null;
  private bookController: BookInteractionController | null = null;
  private audioRef: LibraryAudio | null = null;

  private fireKeyLight: THREE.PointLight | null = null;
  private fireBounceLight: THREE.PointLight | null = null;
  private lampLight: THREE.PointLight | null = null;
  private sconceLightL: THREE.PointLight | null = null;
  private sconceLightR: THREE.PointLight | null = null;
  private sofaRimLight: THREE.PointLight | null = null;
  private duskDirLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private probeGrid: LightProbeGridWebGL | null = null;
  private envTex: THREE.Texture | null = null;

  private composer: EffectComposer | null = null;
  private gtaoPass: HalfResGTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bokehPass: BokehPass | null = null;
  private filmPass: ShaderPass | null = null;
  private fxaaPass: FXAAPass | null = null;

  private isSoftwareGl: boolean;
  private qualityTier: QualityTier;
  private activePreset: CameraPresetId = 'hero';
  private transitioning = false;
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private desiredFov = 42;
  private currentAperture = 0;
  private targetAperture = 0;
  private currentFocus = 5.5;
  private targetFocus = 5.5;

  private frameId = 0;
  private disposed = false;
  private ready = false;
  private debugPaused = false;
  private elapsedSec = 0;
  private lastPerfMs = 0;
  private bootStartMs = 0;
  private reducedMotion = false;

  // Rolling FPS & auto-quality monitor
  private fpsAccumMs = 0;
  private fpsFrames = 0;
  private warmupFrames = 0;
  private slowFrameMsAccum = 0;
  private slowFrameCount = 0;
  private autoDowngraded = false;
  private tickCount = 0;

  constructor(container: HTMLElement, initialQuality: QualityTier, callbacks: LibrarySceneCallbacks = {}) {
    this.bootStartMs = performance.now();
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.qualityTier = this.isSoftwareGl ? 'eco' : initialQuality;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const profile = getQualityProfile(this.qualityTier, this.isSoftwareGl);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.80;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap));
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    // three@0.188 uses PCFShadowMap (PCFSoftShadowMap was deprecated/removed)
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Static shadow map updated only when scene/lighting changes (huge performance win!)
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor(0x0c0a08, 1);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight, false);
    this.renderer.clear();

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.backgroundColor = '#0c0a08';
    canvas.setAttribute('data-testid', 'library-canvas');
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070504);
    // Restrained depth haze eliminating milky wash while keeping corner shadows rich
    this.scene.fog = new THREE.FogExp2(0x070504, 0.014);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const hero = getCameraPreset('hero');
    this.camera = new THREE.PerspectiveCamera(hero.fov, width / Math.max(1, height), 0.12, 34);
    this.camera.position.set(hero.position.x, hero.position.y, hero.position.z);
    this.desiredPos.copy(this.camera.position);
    this.desiredLook.set(hero.target.x, hero.target.y, hero.target.z);
    this.desiredFov = hero.fov;
    this.currentAperture = this.targetAperture = hero.dofAperture;
    this.currentFocus = this.targetFocus = hero.dofFocus;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.desiredLook);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 6.2;
    this.controls.minPolarAngle = 0.65;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this.controls.rotateSpeed = 0.52;
    this.controls.zoomSpeed = 0.65;
    this.controls.update();

    this.controls.addEventListener('start', this.handleUserControlStart);
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    void this.initAsync();
  }

  private async initAsync(): Promise<void> {
    const profile = getQualityProfile(this.qualityTier, this.isSoftwareGl);
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), profile.anisotropyCap);

    this.callbacks.onProgress?.('Pripravujem materiály a drevo...', 0.18);
    const [texPack, models] = await Promise.all([
      loadLibraryTextures(maxAniso),
      loadPolyHavenModels(maxAniso),
    ]);

    if (this.disposed) {
      texPack.dispose();
      models.dispose();
      return;
    }

    this.texPack = texPack;
    this.models = models;

    this.callbacks.onProgress?.('Skladám police, kozub a nábytok...', 0.45);
    await this.yieldFrame();
    const built = buildLibraryRoom(texPack, models, profile.dustCount, profile.emberCount);
    this.roomGroup = built.root;
    this.materials = built.materials;
    this.rig = built.rig;
    this.bookcases = built.bookcases;
    this.addExtraBookcaseFn = built.addExtraBookcase;
    this.removeExtraBookcaseFn = built.removeExtraBookcase;
    this.refreshSpineAtlasFn = built.refreshSpineAtlas;
    this.initialCatalog = built.initialCatalog;
    this.scene.add(this.roomGroup);

    this.bookController = new BookInteractionController(
      this.scene,
      this.camera,
      this.controls,
      this.renderer.domElement,
      built.bookcases,
      built.initialCatalog,
      this.audioRef,
      this.reducedMotion,
      maxAniso,
      {
        onHoverChanged: (t) => this.callbacks.onBookHoverChanged?.(t),
        onActiveChanged: (a) => {
          this.updateBokeh();
          this.callbacks.onBookActiveChanged?.(a);
        },
        onCatalogChanged: (books) => this.callbacks.onCatalogChanged?.(books),
        getCoverBlob: (bookId) => this.callbacks.getCoverBlob?.(bookId),
        onToast: (msg, tone) => this.callbacks.onToast?.(msg, tone),
      },
    );

    // 1. Subtle cool-sky / warm-floor hemisphere fill keeping shadows deep and velvety
    this.hemiLight = new THREE.HemisphereLight(LIGHTING_PALETTE.hemiSky, LIGHTING_PALETTE.hemiGround, 0.08);
    this.scene.add(this.hemiLight);

    // 2. Island 1: Amber fireplace key (ONLY shadow-casting light, static shadow map!)
    this.fireKeyLight = new THREE.PointLight(LIGHTING_PALETTE.fireCore, 16.5, 9.2, 1.80);
    this.fireKeyLight.position.set(this.rig.fireLightAnchor.x + 0.48, 0.68, this.rig.fireLightAnchor.z);
    this.fireKeyLight.castShadow = profile.shadowsEnabled;
    this.fireKeyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    this.fireKeyLight.shadow.bias = -0.0022;
    this.fireKeyLight.shadow.normalBias = 0.04;
    this.fireKeyLight.shadow.radius = 4;
    this.scene.add(this.fireKeyLight);

    // Warm bounce extending fire pool rightward to visibly kiss the sofa left arm & cushions
    this.fireBounceLight = new THREE.PointLight(LIGHTING_PALETTE.fireBounce, 3.6, 5.6, 1.80);
    this.fireBounceLight.position.set(this.rig.fireLightAnchor.x + 1.48, 1.05, this.rig.fireLightAnchor.z + 0.45);
    this.scene.add(this.fireBounceLight);

    // 3. Island 2: Floor lamp (~2700 K warm golden incandescent) meeting fire pool on the sofa
    this.lampLight = new THREE.PointLight(LIGHTING_PALETTE.lampWarm, 15.8, 5.8, 1.82);
    this.lampLight.position.set(
      this.rig.lampLightAnchor.x - 0.20,
      this.rig.lampLightAnchor.y - 0.04,
      this.rig.lampLightAnchor.z + 0.18,
    );
    this.lampLight.castShadow = false;
    this.scene.add(this.lampLight);

    // Subtle non-shadow velvet contour light bringing out sofa folds & rolled arms
    this.sofaRimLight = new THREE.PointLight(LIGHTING_PALETTE.lampWarm, 1.35, 3.2, 2.0);
    this.sofaRimLight.position.set(1.02, 1.30, -0.18);
    this.scene.add(this.sofaRimLight);

    // 4. Back wall brass candle sconces illuminating painting & upper bookcases
    this.sconceLightL = new THREE.PointLight(LIGHTING_PALETTE.candleAmber, 2.7, 4.2, 1.90);
    this.sconceLightL.position.set(-0.72, 2.34, -3.26);
    this.sconceLightR = new THREE.PointLight(LIGHTING_PALETTE.candleAmber, 2.7, 4.2, 1.90);
    this.sconceLightR.position.set(0.80, 2.34, -3.26);
    this.scene.add(this.sconceLightL, this.sconceLightR);

    // 5. Restrained cool twilight directional fill entering tall right window
    this.duskDirLight = new THREE.DirectionalLight(LIGHTING_PALETTE.windowDusk, 0.36);
    this.duskDirLight.position.set(ROOM_BOUNDS.halfWidth + 2.8, 2.9, -1.2);
    this.duskDirLight.target.position.set(0.2, 0.85, -1.1);
    this.scene.add(this.duskDirLight.target);
    this.scene.add(this.duskDirLight);

    // Load prebaked GI + room reflection env map instantaneously (no main-thread freeze!)
    this.callbacks.onProgress?.('Načítavam svetlo a odrazy...', 0.72);
    const baked = await loadPrebakedLighting(this.renderer, '/assets/baked');
    if (this.disposed) return;

    let giLoaded = false;
    if (baked.probeGrid) {
      baked.probeGrid.intensity = 0.20;
      this.scene.add(baked.probeGrid);
      this.probeGrid = baked.probeGrid;
      giLoaded = true;
    }

    let envLoaded = false;
    if (baked.envTexture) {
      this.envTex = baked.envTexture;
      this.scene.environment = this.envTex;
      this.scene.environmentIntensity = 0.22;
      envLoaded = true;
    }

    // Build composer with half-res WebGL2 GTAO + selective bloom + reduced grain + FXAA + AgX
    this.setupComposer();

    // Update static shadow map once
    if (profile.shadowsEnabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // Precompile shaders asynchronously when GPU supports parallel compile
    this.callbacks.onProgress?.('Pripravujem obraz...', 0.90);
    await this.yieldFrame();
    try {
      const glCtx = this.renderer.getContext();
      if (!this.isSoftwareGl && glCtx.getExtension('KHR_parallel_shader_compile')) {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Ignore shader precompile error fallback
      }
    }

    const startupMs = Math.round(performance.now() - this.bootStartMs);

    // Expose verification & dev prebake debug hook
    (window as unknown as { __libraryDebug?: unknown }).__libraryDebug = {
      setPreset: (id: CameraPresetId, instant = true) => this.goToPreset(id, instant),
      getPreset: () => this.activePreset,
      getCamera: () => ({
        pos: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
        target: { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z },
        fov: this.camera.fov,
      }),
      isSoftwareGl: this.isSoftwareGl,
      giBaked: giLoaded,
      envPrebaked: envLoaded,
      qualityTier: this.qualityTier,
      startupMs,
      tickCount: () => this.tickCount,
      loadedTextures: texPack.loadedPolyHavenIds,
      loadedModels: models.loadedIds,
      drawCalls: () => this.renderer.info.render.calls,
      sceneStats: () => {
        const prevAuto = this.renderer.info.autoReset;
        this.renderer.info.autoReset = false;
        this.renderer.info.reset();
        this.renderer.render(this.scene, this.camera);
        const calls = this.renderer.info.render.calls;
        const tris = this.renderer.info.render.triangles;
        this.renderer.info.autoReset = prevAuto;
        return { calls, triangles: tris, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures };
      },
      bakeLightingNow: () => this.devBakeAndExport(),
      bookCount: () => this.bookController?.getBookCount() ?? 0,
      sampleClassicId: () => this.bookController?.getSampleClassicId() ?? null,
      bookScreenPos: (id: string) => this.bookController?.getBookScreenPosition(id) ?? null,
      bookMode: () => this.bookController?.getMode() ?? 'idle',
      pickBook: (id: string) => this.bookController?.pickBook(id) ?? false,
      openBook: () => this.bookController?.openPickedBook(),
      openBookDirectly: (id: string) => this.bookController?.openBookDirectly(id) ?? false,
      flipPage: (dir: 1 | -1) => this.bookController?.flipPage(dir),
      returnBook: () => this.bookController?.returnActiveBook(),
      startMoveMode: () => this.bookController?.startKeyboardMoveMode(),
      getActiveBookcases: () => [...this.activeBookcases],
      setLoopPaused: (paused: boolean) => {
        this.debugPaused = paused;
        if (paused) {
          cancelAnimationFrame(this.frameId);
          window.clearTimeout(this.frameId);
        } else if (this.ready && !this.disposed) {
          this.lastPerfMs = performance.now();
          this.tick();
        }
      },
      renderNow: (stepSec = 0.016) => {
        if (this.ready && !this.disposed) {
          this.updateLivingScene(this.elapsedSec, Math.min(0.1, stepSec));
          this.bookController?.update(stepSec);
          this.renderFrame();
        }
      },
      setCatalogStress: (targetCount = 520) => {
        const current = this.getCatalogBooks();
        const fixture = buildLargeCatalogFixture(current, targetCount);
        const extras = fixture.activeBookcases.filter(
          (id): id is ExtraBookcaseId => id === 'extra-1' || id === 'extra-2',
        );
        this.applyCatalogUpdate(fixture.books, extras, true);
        return { bookCount: fixture.books.length, activeBookcases: [...this.activeBookcases] };
      },
    };

    // Paint the real rendered room frame BEFORE hiding the dark intro veil (zero grey flash!)
    this.lastPerfMs = performance.now();
    this.renderFrame();
    await this.waitPaintedFrame();
    this.renderFrame();
    await this.waitPaintedFrame();

    this.ready = true;
    this.callbacks.onProgress?.('Hotovo', 1.0);
    this.callbacks.onReady?.({
      isSoftwareGl: this.isSoftwareGl,
      giBaked: giLoaded,
      loadedTextures: texPack.loadedPolyHavenIds,
      loadedModels: models.loadedIds,
      startupMs,
    });

    this.tick();

    // Non-blocking fallback when /assets/baked/ files are missing
    if (!envLoaded) {
      window.setTimeout(() => {
        if (!this.disposed) this.captureRoomEnvironment(this.isSoftwareGl ? 64 : 128);
      }, 90);
    }
    if (!giLoaded) {
      window.setTimeout(() => {
        if (!this.disposed) void this.bakeIncrementalFallback();
      }, 160);
    }
  }

  private yieldFrame(): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, 16));
  }

  private waitPaintedFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  /**
   * Incremental non-blocking fallback when prebaked GI atlas is missing on disk.
   */
  private async bakeIncrementalFallback(): Promise<void> {
    if (this.disposed || this.probeGrid) return;
    const profile = getQualityProfile(this.qualityTier, this.isSoftwareGl);
    const [nx, ny, nz] = profile.probeResolution;
    const grid = new LightProbeGridWebGL(6.3, 3.6, 6.8, nx, ny, nz);
    grid.position.set(0, 1.85, -0.1);
    grid.intensity = 0.42;

    const ok = await bakeProbeGridIncremental(this.renderer, this.scene, grid, {
      cubemapSize: profile.probeCubemapSize,
      bounces: profile.probeBounces,
      chunkSize: this.isSoftwareGl ? 4 : 8,
      isCancelled: () => this.disposed,
    });
    if (ok && !this.disposed) {
      this.scene.add(grid);
      this.probeGrid = grid;
      if (this.fireKeyLight?.castShadow) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      const dbg = (window as unknown as { __libraryDebug?: { giBaked?: boolean } }).__libraryDebug;
      if (dbg) dbg.giBaked = true;
    } else {
      grid.dispose();
    }
  }

  /**
   * Dev-only helper used by /scripts/bake-gi.mjs to precompute and export raw binary GI + env maps.
   */
  private devBakeAndExport(): {
    manifest: unknown;
    giBase64: string | null;
    envBase64: string | null;
  } {
    const prevEnv = this.scene.environment;
    const prevGrid = this.probeGrid;
    if (prevGrid) this.scene.remove(prevGrid);
    this.scene.environment = null;

    // 1. Capture crisp room cubemap reflection
    const cubeSize = 64;
    const cubeRT = new THREE.WebGLCubeRenderTarget(cubeSize, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const cubeCam = new THREE.CubeCamera(0.25, 22, cubeRT);
    cubeCam.position.set(0.18, 1.48, -0.78);
    this.scene.add(cubeCam);
    cubeCam.update(this.renderer, this.scene);
    this.scene.remove(cubeCam);

    // 2. Bake LightProbeGridWebGL indirect irradiance volume
    const grid = new LightProbeGridWebGL(6.3, 3.6, 6.8, 6, 4, 6);
    grid.position.set(0, 1.85, -0.1);
    grid.intensity = 0.42;
    this.scene.add(grid);
    grid.bake(this.renderer, this.scene, {
      cubemapSize: 16,
      near: 0.15,
      far: 16,
      bounces: 1,
    });

    const exported = exportBakedLightingData(this.renderer, grid, cubeRT);

    // Restore scene state
    this.scene.remove(grid);
    grid.dispose();
    cubeRT.dispose();
    if (prevGrid) this.scene.add(prevGrid);
    this.scene.environment = prevEnv;

    return {
      manifest: exported.manifest,
      giBase64: exported.giBytes ? bytesToBase64(exported.giBytes) : null,
      envBase64: exported.envBytes ? bytesToBase64(exported.envBytes) : null,
    };
  }

  /**
   * Renders a cubemap from inside the reading room so brass sconces, vase, glasses,
   * and clearcoat walnut reflect real firelight, lamp glow, and blue dusk window.
   */
  private captureRoomEnvironment(size = 64): void {
    if (!this.rig) return;
    const prevEnv = this.scene.environment;
    this.scene.environment = null;

    const cubeRT = new THREE.WebGLCubeRenderTarget(size, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const cubeCam = new THREE.CubeCamera(0.25, 22, cubeRT);
    cubeCam.position.set(0.18, 1.48, -0.78);
    this.scene.add(cubeCam);
    cubeCam.update(this.renderer, this.scene);
    this.scene.remove(cubeCam);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileCubemapShader();
    const envRT = pmrem.fromCubemap(cubeRT.texture);
    if (this.envTex) this.envTex.dispose();
    this.envTex = envRT.texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.44;

    pmrem.dispose();
    cubeRT.dispose();
    if (prevEnv && prevEnv !== this.envTex) prevEnv.dispose();
  }

  private setupComposer(): void {
    const profile = getQualityProfile(this.qualityTier, this.isSoftwareGl);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);

    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);

    composer.addPass(new RenderPass(this.scene, this.camera));

    // Half-resolution WebGL2 GTAO pass for crisp contact & crevice occlusion
    if (profile.aoEnabled) {
      const gtao = new HalfResGTAOPass(this.scene, this.camera, w, h);
      gtao.intensity = 0.72;
      gtao.radius = 0.42;
      composer.addPass(gtao);
      this.gtaoPass = gtao;
    }

    // Selective gentle bloom ONLY on bright flame hearts, candle tips, and glowing bulb (>2.25)
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.08,
      0.28,
      2.25,
    );
    composer.addPass(bloom);
    this.bloomPass = bloom;

    // Subtle close-up depth of field (GPU high only; aperture = 0 keeps hero shot sharp)
    if (profile.dofEnabled) {
      const bokeh = new BokehPass(this.scene, this.camera, {
        focus: this.currentFocus,
        aperture: this.currentAperture,
        maxblur: 0.0045,
      });
      bokeh.enabled = false;
      composer.addPass(bokeh);
      this.bokehPass = bokeh;
    }

    // Fine film grain reduced to 1/3 (0.004) + gentle edge vignette
    const film = new ShaderPass(FilmFinishShader);
    composer.addPass(film);
    this.filmPass = film;

    // Clean FXAA anti-aliasing on thin mullions, glasses & brass rims
    const fxaa = new FXAAPass();
    fxaa.material.uniforms.resolution.value.set(1 / Math.max(1, w * pr), 1 / Math.max(1, h * pr));
    composer.addPass(fxaa);
    this.fxaaPass = fxaa;

    // Final AgX tone mapping + sRGB conversion
    composer.addPass(new OutputPass());

    this.composer = composer;
  }

  private handleUserControlStart = () => {
    this.transitioning = false;
  };

  private handleWindowBlur = () => {
    this.resetOrbitDragSafety();
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.resetOrbitDragSafety();
    }
  };

  private resetOrbitDragSafety(): void {
    const mode = this.bookController?.getMode() ?? 'idle';
    if (mode !== 'idle') return;
    this.controls.enabled = false;
    this.controls.update();
    requestAnimationFrame(() => {
      if (!this.disposed && (this.bookController?.getMode() ?? 'idle') === 'idle') {
        this.controls.enabled = true;
      }
    });
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const profile = getQualityProfile(this.qualityTier, this.isSoftwareGl);
    const pr = Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);

    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.gtaoPass) {
      this.gtaoPass.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
    if (this.fxaaPass) {
      this.fxaaPass.material.uniforms.resolution.value.set(1 / Math.max(1, w * pr), 1 / Math.max(1, h * pr));
    }
    if (this.ready) {
      this.renderFrame();
    }
  };

  public goToPreset(id: CameraPresetId, instant = false): void {
    if (this.bookController && this.bookController.getMode() !== 'idle') {
      this.bookController.returnActiveBook();
    }
    this.controls.enabled = true;
    const preset = getCameraPreset(id);
    this.activePreset = preset.id;
    this.desiredPos.set(preset.position.x, preset.position.y, preset.position.z);
    this.desiredLook.set(preset.target.x, preset.target.y, preset.target.z);
    this.desiredFov = preset.fov;
    this.targetAperture = preset.dofAperture;
    this.targetFocus = preset.dofFocus;

    if (instant || this.reducedMotion || this.isSoftwareGl) {
      this.camera.position.copy(this.desiredPos);
      this.controls.target.copy(this.desiredLook);
      this.camera.fov = this.desiredFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.currentAperture = this.targetAperture;
      this.currentFocus = this.targetFocus;
      this.updateBokeh();
      this.transitioning = false;
      this.renderFrame();
    } else {
      this.transitioning = true;
    }
    this.callbacks.onPresetChanged?.(preset.id);
  }

  private updateBokeh(): void {
    if (!this.bokehPass) return;
    const mode = this.bookController?.getMode() ?? 'idle';
    const readingBook = mode === 'picked' || mode === 'open';
    const active = !readingBook && this.currentAperture > 0.00001;
    this.bokehPass.enabled = active;
    if (active) {
      const u = this.bokehPass.uniforms as Record<string, { value: number }>;
      u.focus.value = this.currentFocus;
      u.aperture.value = this.currentAperture;
    }
  }

  public setQualityTier(tier: QualityTier): void {
    if (tier === this.qualityTier) return;
    this.qualityTier = tier;
    const profile = getQualityProfile(tier, this.isSoftwareGl);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap));
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    if (this.fireKeyLight) {
      this.fireKeyLight.castShadow = profile.shadowsEnabled;
      this.renderer.shadowMap.needsUpdate = profile.shadowsEnabled;
    }
    if (this.bokehPass && !profile.dofEnabled) {
      this.bokehPass.enabled = false;
    }
    this.handleResize();
    this.callbacks.onQualityChanged?.(tier);
  }

  public getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  public setAudio(audio: LibraryAudio | null): void {
    this.audioRef = audio;
    this.bookController?.setAudio(audio);
  }

  public handleBookKeyDown(key: string): boolean {
    return this.bookController?.handleKeyDown(key) ?? false;
  }

  public openPickedBook(): void {
    this.bookController?.openPickedBook();
  }

  public flipBookPage(dir: 1 | -1): void {
    this.bookController?.flipPage(dir);
  }

  public returnActiveBook(): void {
    this.bookController?.returnActiveBook();
  }

  public startBookMoveMode(): void {
    this.bookController?.startKeyboardMoveMode();
  }

  public getInitialCatalog(): { books: BookRecord[]; initialSlots: Map<string, ComputedBookSlot> } | null {
    return this.initialCatalog;
  }

  public getCatalogBooks(): BookRecord[] {
    return this.bookController?.getBooks() ?? [];
  }

  public applyCatalogUpdate(
    books: readonly BookRecord[],
    extraBookcases: readonly ExtraBookcaseId[],
    refreshAtlas = true,
  ): void {
    const extras = new Set<ExtraBookcaseId>(extraBookcases);
    for (const id of ['extra-1', 'extra-2'] as const) {
      if (extras.has(id)) {
        this.addExtraBookcaseFn?.(id);
      } else {
        this.removeExtraBookcaseFn?.(id);
      }
    }
    this.activeBookcases = ['left', 'right', ...extraBookcases];
    if (refreshAtlas) {
      this.refreshSpineAtlasFn?.(books);
    }
    this.bookController?.setCatalog(books, this.activeBookcases);
    if (this.fireKeyLight?.castShadow) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public addExtraBookcase(id: ExtraBookcaseId): void {
    this.addExtraBookcaseFn?.(id);
    if (!this.activeBookcases.includes(id)) {
      this.activeBookcases = [...this.activeBookcases, id];
    }
    const books = this.getCatalogBooks();
    this.bookController?.setCatalog(books, this.activeBookcases);
    if (this.fireKeyLight?.castShadow) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  public removeExtraBookcase(id: ExtraBookcaseId): void {
    this.removeExtraBookcaseFn?.(id);
    this.activeBookcases = this.activeBookcases.filter((bc) => bc !== id);
    const books = this.getCatalogBooks();
    this.bookController?.setCatalog(books, this.activeBookcases);
  }

  public pickBook(bookId: string): boolean {
    return this.bookController?.pickBook(bookId) ?? false;
  }

  public pullForwardBook(bookId: string): boolean {
    return this.bookController?.pullForwardBook(bookId) ?? false;
  }

  public openBookDirectly(bookId: string): boolean {
    return this.bookController?.openBookDirectly(bookId) ?? false;
  }

  public flyToBook(bookId: string, openInspect = false, openPagesDirectly = false): void {
    const book = this.bookController?.getBookById(bookId);
    if (!book || !this.bookcases) return;
    const bc = this.bookcases.get(book.placement.bookcaseId);
    if (!bc) return;

    if (this.bookController && this.bookController.getMode() !== 'idle') {
      this.bookController.returnActiveBook();
    }
    this.controls.enabled = true;
    bc.group.updateMatrixWorld();

    const cfg = BOOKCASE_CONFIGS[book.placement.bookcaseId];
    const bayCenterX = book.placement.bayIndex === 0 ? -bc.bayOffsetX : bc.bayOffsetX;
    const shelfY = cfg.dims.shelfBottomYs[book.placement.shelfIndex] ?? 1.25;
    const targetLocal = new THREE.Vector3(bayCenterX, shelfY + 0.14, 0.10);
    const camLocal = new THREE.Vector3(bayCenterX, shelfY + 0.16, 1.55);

    const targetWorld = targetLocal.applyMatrix4(bc.group.matrixWorld);
    const camWorld = camLocal.applyMatrix4(bc.group.matrixWorld);
    const clampedCam = clampCameraInsideRoom(camWorld, ROOM_BOUNDS, 0.28);

    this.desiredPos.set(clampedCam.x, clampedCam.y, clampedCam.z);
    this.desiredLook.copy(targetWorld);
    this.desiredFov = 39;
    this.targetAperture = 0;
    this.targetFocus = 2.2;

    if (this.reducedMotion || this.isSoftwareGl) {
      this.camera.position.copy(this.desiredPos);
      this.controls.target.copy(this.desiredLook);
      this.camera.fov = this.desiredFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.transitioning = false;
    } else {
      this.transitioning = true;
    }

    if (openPagesDirectly) {
      this.bookController?.openBookDirectly(bookId);
    } else if (openInspect) {
      this.bookController?.pickBook(bookId);
    } else {
      this.bookController?.pullForwardBook(bookId);
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.debugPaused) return;
    const isIdleSw = !this.transitioning && (this.bookController?.getMode() ?? 'idle') === 'idle';
    const delayMs = isIdleSw ? 550 : 320;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, delayMs);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed || this.debugPaused) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      polls++;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (state === gl.UNSIGNALED && polls < 30) {
        this.frameId = window.setTimeout(poll, 20);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, delayMs);
      }
    };
    this.frameId = window.setTimeout(poll, 20);
  }

  private renderFrame(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateLivingScene(t: number, dt: number): void {
    if (!this.rig) return;
    const motionScale = this.reducedMotion ? 0.25 : 1.0;

    // 1. Irregular natural golden-amber firelight breathing
    const flicker = computeFireFlicker(t * motionScale, 1.0);
    if (this.fireKeyLight) {
      this.fireKeyLight.intensity = 16.5 * flicker.intensityFactor;
      this.fireKeyLight.position.set(
        this.rig.fireLightAnchor.x + 0.48 + flicker.offsetX,
        0.68 + flicker.offsetY,
        this.rig.fireLightAnchor.z + flicker.offsetX * 0.55,
      );
    }
    if (this.fireBounceLight) {
      this.fireBounceLight.intensity = 3.6 * (0.88 + 0.12 * flicker.intensityFactor);
    }
    this.rig.emberShader.uniforms.uTime.value = t * motionScale;
    this.rig.emberBedShader.uniforms.uTime.value = t * motionScale;

    for (const fMat of this.rig.fireFlames) {
      fMat.uniforms.uTime.value = t * motionScale;
      fMat.uniforms.uIntensity.value = 0.94 + 0.15 * flicker.intensityFactor;
    }

    // 2. Gentle candle flicker
    const cFlickerL = computeFireFlicker(t * 0.9 * motionScale, 3.4);
    const cFlickerR = computeFireFlicker(t * 0.95 * motionScale, 7.1);
    if (this.sconceLightL) this.sconceLightL.intensity = 2.6 * (0.91 + 0.09 * cFlickerL.intensityFactor);
    if (this.sconceLightR) this.sconceLightR.intensity = 2.6 * (0.91 + 0.09 * cFlickerR.intensityFactor);
    for (const cMat of this.rig.candleFlames) {
      cMat.uniforms.uTime.value = t * motionScale;
    }

    // 3. Dusk sky & wet rain glass
    this.rig.windowBackdrop.uniforms.uTime.value = t * motionScale;
    this.rig.windowRain.uniforms.uTime.value = t * motionScale;

    // 4. Barely perceptible curtain sway
    this.rig.curtains.forEach((curtain, idx) => {
      curtain.rotation.z = Math.sin(t * 0.58 * motionScale + idx * 1.4) * 0.008;
    });

    // 5. Teacup curling steam
    for (const sMat of this.rig.steamMaterials) {
      sMat.uniforms.uTime.value = t * motionScale;
    }

    // 6. Lazy golden dust motes
    const dAttr = this.rig.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    const base = this.rig.dustBasePositions;
    const phases = this.rig.dustPhases;
    for (let i = 0; i < phases.length; i++) {
      const p = phases[i];
      dAttr.setXYZ(
        i,
        base[i * 3] + Math.sin(t * 0.22 + p) * 0.10,
        base[i * 3 + 1] + Math.sin(t * 0.18 + p * 1.7) * 0.08,
        base[i * 3 + 2] + Math.cos(t * 0.20 + p * 1.3) * 0.10,
      );
    }
    dAttr.needsUpdate = true;

    // 7. Rising tiny hearth ember sparks
    const eAttr = this.rig.emberPoints.geometry.attributes.position as THREE.BufferAttribute;
    const eSeeds = this.rig.emberSeeds;
    for (let i = 0; i < eSeeds.length; i++) {
      const seed = eSeeds[i];
      const life = (t * (0.28 + seed * 0.28) + seed * 5.0) % 1.0;
      const x = this.rig.fireLightAnchor.x - 0.12 + Math.sin(t * 3.1 + seed * 12) * 0.09 * life;
      const y = 0.24 + life * 1.08;
      const z = this.rig.fireLightAnchor.z + (seed - 0.5) * 0.44 + Math.cos(t * 2.4 + seed * 9) * 0.07 * life;
      eAttr.setXYZ(i, x, y, z);
    }
    eAttr.needsUpdate = true;

    // 8. Subtle film grain time (disabled while reading/inspecting a book for crisp typography!)
    const bookMode = this.bookController?.getMode() ?? 'idle';
    const readingBook = bookMode === 'picked' || bookMode === 'open';
    if (this.filmPass) {
      this.filmPass.uniforms.uTime.value = t * motionScale;
      this.filmPass.uniforms.uGrainAmount.value = readingBook ? 0 : 0.004;
    }
    this.updateBokeh();

    // 9. Smooth damped camera & DOF transitions
    if (this.transitioning) {
      const lambda = 4.0;
      _tmpTargetPos.set(
        dampValue(this.camera.position.x, this.desiredPos.x, lambda, dt),
        dampValue(this.camera.position.y, this.desiredPos.y, lambda, dt),
        dampValue(this.camera.position.z, this.desiredPos.z, lambda, dt),
      );
      _tmpTargetLook.set(
        dampValue(this.controls.target.x, this.desiredLook.x, lambda, dt),
        dampValue(this.controls.target.y, this.desiredLook.y, lambda, dt),
        dampValue(this.controls.target.z, this.desiredLook.z, lambda, dt),
      );
      this.camera.position.copy(_tmpTargetPos);
      this.controls.target.copy(_tmpTargetLook);
      const nextFov = dampValue(this.camera.fov, this.desiredFov, lambda, dt);
      if (Math.abs(nextFov - this.camera.fov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      this.currentAperture = dampValue(this.currentAperture, this.targetAperture, lambda, dt);
      this.currentFocus = dampValue(this.currentFocus, this.targetFocus, lambda, dt);
      this.updateBokeh();
      if (
        this.camera.position.distanceTo(this.desiredPos) < 0.012 &&
        this.controls.target.distanceTo(this.desiredLook) < 0.012
      ) {
        this.camera.position.copy(this.desiredPos);
        this.controls.target.copy(this.desiredLook);
        this.currentAperture = this.targetAperture;
        this.currentFocus = this.targetFocus;
        this.updateBokeh();
        this.transitioning = false;
      }
    }

    const clampedTarget = clampOrbitTargetInsideRoom(this.controls.target, ROOM_BOUNDS);
    this.controls.target.set(clampedTarget.x, clampedTarget.y, clampedTarget.z);
    const clamped = clampCameraInsideRoom(this.camera.position, ROOM_BOUNDS, 0.24);
    this.camera.position.set(clamped.x, clamped.y, clamped.z);
    this.controls.update();
  }

  private tick = () => {
    if (this.disposed || !this.ready || this.debugPaused) return;
    this.tickCount++;
    const now = performance.now();
    const rawDeltaMs = now - this.lastPerfMs;
    const rawBookDt = Math.min(0.45, Math.max(0.001, rawDeltaMs / 1000));
    const dt = Math.min(0.1, rawBookDt);
    this.lastPerfMs = now;
    this.elapsedSec += dt;

    // Rolling FPS reporter (every ~500 ms) + automatic quality fallback on slow real GPUs
    this.warmupFrames++;
    if (this.warmupFrames > 4) {
      this.fpsAccumMs += rawDeltaMs;
      this.fpsFrames++;
      if (this.fpsAccumMs >= 500) {
        const fps = Math.round((this.fpsFrames * 1000) / Math.max(1, this.fpsAccumMs));
        this.callbacks.onFpsUpdate?.(fps);
        this.fpsAccumMs = 0;
        this.fpsFrames = 0;
      }
      if (!this.isSoftwareGl && !this.autoDowngraded && this.qualityTier === 'high') {
        this.slowFrameMsAccum += rawDeltaMs;
        this.slowFrameCount++;
        if (this.slowFrameCount >= 20) {
          const avg = this.slowFrameMsAccum / this.slowFrameCount;
          if (avg > 55) {
            this.autoDowngraded = true;
            this.setQualityTier('eco');
          }
          this.slowFrameMsAccum = 0;
          this.slowFrameCount = 0;
        }
      }
    }

    this.updateLivingScene(this.elapsedSec, dt);
    this.bookController?.update(rawBookDt);
    this.renderFrame();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.controls.removeEventListener('start', this.handleUserControlStart);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.bookController?.dispose();
    this.bookController = null;
    if (this.bookcases) {
      for (const handle of this.bookcases.values()) {
        handle.dispose();
      }
      this.bookcases.clear();
      this.bookcases = null;
    }

    if (this.probeGrid) {
      this.probeGrid.dispose();
      this.probeGrid = null;
    }
    if (this.gtaoPass) {
      this.gtaoPass.dispose();
      this.gtaoPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.roomGroup) {
      this.roomGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
          if (obj.geometry) obj.geometry.dispose();
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((item) => item.dispose());
          else if (m) m.dispose();
        }
      });
    }
    this.materials?.dispose();
    this.texPack?.dispose();
    this.models?.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    delete (window as unknown as { __libraryDebug?: unknown }).__libraryDebug;
  }
}
