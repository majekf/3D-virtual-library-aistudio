import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Lightweight half-resolution Ground-Truth Ambient Occlusion (GTAO-inspired horizon
 * integral with depth-derived view normals + edge-preserving bilateral blur composite).
 * Implemented natively for WebGL2 EffectComposer because three@0.188 removed GTAOPass.js
 * in favor of WebGPU TSL GTAONode.
 */
export class HalfResGTAOPass extends Pass {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private depthRT: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private aoMaterial: THREE.ShaderMaterial;
  private blurMaterial: THREE.ShaderMaterial;
  private compMaterial: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;
  private normalOverride: THREE.MeshNormalMaterial;
  private aoWidth: number;
  private aoHeight: number;
  public intensity = 0.72;
  public radius = 0.42;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    super();
    this.needsSwap = true;
    this.scene = scene;
    this.camera = camera;
    this.aoWidth = Math.max(2, Math.floor(width * 0.5));
    this.aoHeight = Math.max(2, Math.floor(height * 0.5));

    // Half-res depth + view-space normal prepass target
    this.depthRT = new THREE.WebGLRenderTarget(this.aoWidth, this.aoHeight, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
    });
    this.depthRT.depthTexture = new THREE.DepthTexture(this.aoWidth, this.aoHeight);
    this.depthRT.depthTexture.type = THREE.UnsignedIntType;

    this.aoRT = new THREE.WebGLRenderTarget(this.aoWidth, this.aoHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.blurRT = new THREE.WebGLRenderTarget(this.aoWidth, this.aoHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    this.normalOverride = new THREE.MeshNormalMaterial();

    this.aoMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: this.depthRT.depthTexture },
        tNormal: { value: this.depthRT.texture },
        uResolution: { value: new THREE.Vector2(this.aoWidth, this.aoHeight) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uProjMatrix: { value: camera.projectionMatrix.clone() },
        uInvProjMatrix: { value: camera.projectionMatrixInverse.clone() },
        uRadius: { value: this.radius },
        uBias: { value: 0.032 },
        uIntensity: { value: this.intensity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDepth;
        uniform sampler2D tNormal;
        uniform vec2 uResolution;
        uniform float uCameraNear;
        uniform float uCameraFar;
        uniform mat4 uProjMatrix;
        uniform mat4 uInvProjMatrix;
        uniform float uRadius;
        uniform float uBias;
        uniform float uIntensity;
        varying vec2 vUv;

        float interleavedNoise(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }

        vec3 getViewPos(vec2 uv) {
          float z = texture2D(tDepth, uv).x;
          vec4 ndc = vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
          vec4 vp = uInvProjMatrix * ndc;
          return vp.xyz / vp.w;
        }

        void main() {
          float rawZ = texture2D(tDepth, vUv).x;
          if (rawZ >= 0.9999) {
            gl_FragColor = vec4(1.0);
            return;
          }

          vec3 viewPos = getViewPos(vUv);
          vec3 encodedN = texture2D(tNormal, vUv).xyz;
          vec3 normal = normalize(encodedN * 2.0 - 1.0);

          float dist = -viewPos.z;
          float worldRadius = uRadius;
          float pixelRadius = clamp((worldRadius * uProjMatrix[1][1] * 0.5) / max(dist, 0.25), 0.004, 0.065);

          float rot = interleavedNoise(gl_FragCoord.xy) * 6.2831853;
          float occlusion = 0.0;
          const int DIRS = 6;
          const int STEPS = 3;

          for (int d = 0; d < DIRS; d++) {
            float angle = rot + float(d) * (6.2831853 / float(DIRS));
            vec2 dir = vec2(cos(angle), sin(angle));
            float maxHorizon = 0.0;
            for (int s = 1; s <= STEPS; s++) {
              float frac = float(s) / float(STEPS);
              vec2 sampleUv = clamp(vUv + dir * pixelRadius * frac, 0.001, 0.999);
              vec3 samplePos = getViewPos(sampleUv);
              vec3 v = samplePos - viewPos;
              float len = length(v);
              if (len < 0.002 || len > worldRadius * 1.8) continue;
              float ndotv = max(0.0, dot(normal, v / len) - uBias);
              float falloff = clamp(1.0 - (len / (worldRadius * 1.8)), 0.0, 1.0);
              maxHorizon = max(maxHorizon, ndotv * falloff * falloff);
            }
            occlusion += maxHorizon;
          }

          float ao = 1.0 - clamp((occlusion / float(DIRS)) * uIntensity * 2.35, 0.0, 0.84);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tAO: { value: this.aoRT.texture },
        tDepth: { value: this.depthRT.depthTexture },
        uTexelSize: { value: new THREE.Vector2(1 / this.aoWidth, 1 / this.aoHeight) },
        uDirection: { value: new THREE.Vector2(1, 0) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAO;
        uniform sampler2D tDepth;
        uniform vec2 uTexelSize;
        uniform vec2 uDirection;
        varying vec2 vUv;

        void main() {
          float centerD = texture2D(tDepth, vUv).x;
          float sum = texture2D(tAO, vUv).r * 0.28;
          float wSum = 0.28;

          for (int i = -2; i <= 2; i++) {
            if (i == 0) continue;
            vec2 off = uDirection * uTexelSize * float(i) * 1.6;
            vec2 suv = clamp(vUv + off, 0.001, 0.999);
            float d = texture2D(tDepth, suv).x;
            float depthW = exp(-abs(d - centerD) * 420.0);
            float kW = (abs(float(i)) < 1.5 ? 0.22 : 0.14) * depthW;
            sum += texture2D(tAO, suv).r * kW;
            wSum += kW;
          }

          float v = sum / max(wSum, 0.0001);
          gl_FragColor = vec4(v, v, v, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.compMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tAO: { value: this.aoRT.texture },
        uBlend: { value: 0.78 },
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
        uniform sampler2D tAO;
        uniform float uBlend;
        varying vec2 vUv;
        void main() {
          vec4 col = texture2D(tDiffuse, vUv);
          float ao = mix(1.0, texture2D(tAO, vUv).r, uBlend);
          // Warm dark-academia crevice tint instead of cold grey mud
          vec3 aoTint = mix(vec3(0.03, 0.02, 0.015), vec3(1.0), ao);
          gl_FragColor = vec4(col.rgb * aoTint, col.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.aoMaterial);
  }

  public setSize(width: number, height: number): void {
    this.aoWidth = Math.max(2, Math.floor(width * 0.5));
    this.aoHeight = Math.max(2, Math.floor(height * 0.5));
    this.depthRT.setSize(this.aoWidth, this.aoHeight);
    this.aoRT.setSize(this.aoWidth, this.aoHeight);
    this.blurRT.setSize(this.aoWidth, this.aoHeight);
    this.aoMaterial.uniforms.uResolution.value.set(this.aoWidth, this.aoHeight);
    this.blurMaterial.uniforms.uTexelSize.value.set(1 / this.aoWidth, 1 / this.aoHeight);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const prevOverride = this.scene.overrideMaterial;
    const prevBackground = this.scene.background;
    const prevFog = this.scene.fog;
    const prevTarget = renderer.getRenderTarget();

    // 1. Half-resolution normal + depth prepass (hide transparent additive flame/steam/glow meshes cleanly)
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((obj) => {
      if (obj.visible && (obj instanceof THREE.Points || obj instanceof THREE.Sprite || (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial && obj.material.transparent))) {
        obj.visible = false;
        hidden.push(obj);
      }
    });

    this.scene.overrideMaterial = this.normalOverride;
    this.scene.background = null;
    this.scene.fog = null;
    renderer.setRenderTarget(this.depthRT);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    this.scene.overrideMaterial = prevOverride;
    this.scene.background = prevBackground;
    this.scene.fog = prevFog;
    for (const obj of hidden) obj.visible = true;

    // 2. Half-res horizon AO sampling
    this.aoMaterial.uniforms.uCameraNear.value = this.camera.near;
    this.aoMaterial.uniforms.uCameraFar.value = this.camera.far;
    this.aoMaterial.uniforms.uProjMatrix.value.copy(this.camera.projectionMatrix);
    this.aoMaterial.uniforms.uInvProjMatrix.value.copy(this.camera.projectionMatrixInverse);
    this.aoMaterial.uniforms.uRadius.value = this.radius;
    this.aoMaterial.uniforms.uIntensity.value = this.intensity;

    this.fsQuad.material = this.aoMaterial;
    renderer.setRenderTarget(this.aoRT);
    this.fsQuad.render(renderer);

    // 3. Separable depth-aware bilateral blur
    this.fsQuad.material = this.blurMaterial;
    this.blurMaterial.uniforms.tAO.value = this.aoRT.texture;
    this.blurMaterial.uniforms.uDirection.value.set(1, 0);
    renderer.setRenderTarget(this.blurRT);
    this.fsQuad.render(renderer);

    this.blurMaterial.uniforms.tAO.value = this.blurRT.texture;
    this.blurMaterial.uniforms.uDirection.value.set(0, 1);
    renderer.setRenderTarget(this.aoRT);
    this.fsQuad.render(renderer);

    // 4. Composite onto scene readBuffer
    this.fsQuad.material = this.compMaterial;
    this.compMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMaterial.uniforms.tAO.value = this.aoRT.texture;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.fsQuad.render(renderer);
    renderer.setRenderTarget(prevTarget);
  }

  public dispose(): void {
    this.depthRT.depthTexture?.dispose();
    this.depthRT.dispose();
    this.aoRT.dispose();
    this.blurRT.dispose();
    this.aoMaterial.dispose();
    this.blurMaterial.dispose();
    this.compMaterial.dispose();
    this.normalOverride.dispose();
    this.fsQuad.dispose();
  }
}
