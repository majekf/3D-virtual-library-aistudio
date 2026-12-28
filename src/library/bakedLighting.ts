import * as THREE from 'three';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';

export interface BakedLightingManifest {
  version: number;
  createdAt: string;
  gi?: {
    file: string;
    width: number;
    height: number;
    depth: number;
    position: [number, number, number];
    resolution: [number, number, number];
    texWidth: number;
    texHeight: number;
    texDepth: number;
    dataType: 'uint16';
  };
  env?: {
    file: string;
    faceSize: number;
    dataType: 'uint16';
  };
}

/**
 * Helper to encode raw Float32 pixels into HalfFloat (Uint16) for compact offline storage.
 */
function encodeFloat32ToHalfArray(src: Float32Array): Uint16Array {
  const out = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = THREE.DataUtils.toHalfFloat(src[i]);
  }
  return out;
}

/**
 * Safely creates a CubeTexture from 6 raw HalfFloat RGBA faces stored consecutively.
 */
function createHalfFloatCubeTexture(raw: Uint16Array, faceSize: number): THREE.CubeTexture {
  const faceLen = faceSize * faceSize * 4;
  const images: THREE.DataTexture[] = [];
  for (let f = 0; f < 6; f++) {
    const slice = raw.slice(f * faceLen, (f + 1) * faceLen);
    const dt = new THREE.DataTexture(slice, faceSize, faceSize, THREE.RGBAFormat, THREE.HalfFloatType);
    dt.needsUpdate = true;
    images.push(dt);
  }
  const cube = new THREE.CubeTexture(images);
  cube.format = THREE.RGBAFormat;
  cube.type = THREE.HalfFloatType;
  cube.minFilter = THREE.LinearMipmapLinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.generateMipmaps = true;
  cube.needsUpdate = true;
  return cube;
}

/**
 * Attempts to fetch prebaked LightProbeGridWebGL atlas and room CubeCamera environment map
 * from /assets/baked/ so startup finishes instantaneously with zero main-thread blocking.
 */
export async function loadPrebakedLighting(
  renderer: THREE.WebGLRenderer,
  baseUrl = '/assets/baked',
): Promise<{
  probeGrid: LightProbeGridWebGL | null;
  envTexture: THREE.Texture | null;
  manifest: BakedLightingManifest | null;
}> {
  let manifest: BakedLightingManifest | null = null;
  try {
    const res = await fetch(`${baseUrl}/manifest.json`, { cache: 'no-cache' });
    if (!res.ok) return { probeGrid: null, envTexture: null, manifest: null };
    manifest = (await res.json()) as BakedLightingManifest;
  } catch {
    return { probeGrid: null, envTexture: null, manifest: null };
  }

  let probeGrid: LightProbeGridWebGL | null = null;
  let envTexture: THREE.Texture | null = null;

  if (manifest.gi) {
    try {
      const giRes = await fetch(`${baseUrl}/${manifest.gi.file}`, { cache: 'no-cache' });
      if (giRes.ok) {
        const buf = await giRes.arrayBuffer();
        const data = new Uint16Array(buf);
        const { texWidth, texHeight, texDepth, width, height, depth, resolution, position } = manifest.gi;
        const expected = texWidth * texHeight * texDepth * 4;
        if (data.length === expected) {
          const grid = new LightProbeGridWebGL(width, height, depth, resolution[0], resolution[1], resolution[2]);
          grid.position.set(position[0], position[1], position[2]);
          grid.updateBoundingBox();
          const tex3d = new THREE.Data3DTexture(data, texWidth, texHeight, texDepth);
          tex3d.format = THREE.RGBAFormat;
          tex3d.type = THREE.HalfFloatType;
          tex3d.minFilter = THREE.LinearFilter;
          tex3d.magFilter = THREE.LinearFilter;
          tex3d.unpackAlignment = 1;
          tex3d.needsUpdate = true;
          grid.texture = tex3d;
          probeGrid = grid;
        }
      }
    } catch {
      probeGrid = null;
    }
  }

  if (manifest.env) {
    try {
      const envRes = await fetch(`${baseUrl}/${manifest.env.file}`, { cache: 'no-cache' });
      if (envRes.ok) {
        const buf = await envRes.arrayBuffer();
        const data = new Uint16Array(buf);
        const fs = manifest.env.faceSize;
        if (data.length === fs * fs * 4 * 6) {
          const cubeTex = createHalfFloatCubeTexture(data, fs);
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileCubemapShader();
          const envRT = pmrem.fromCubemap(cubeTex);
          envTexture = envRT.texture;
          pmrem.dispose();
          (cubeTex.images as THREE.Texture[]).forEach((img) => img?.dispose?.());
          cubeTex.dispose();
        }
      }
    } catch {
      envTexture = null;
    }
  }

  return { probeGrid, envTexture, manifest };
}

/**
 * Serializes a live-baked LightProbeGridWebGL and room CubeRenderTarget into raw
 * HalfFloat Uint16 binary buffers + manifest JSON (used strictly by dev bake script).
 */
export function exportBakedLightingData(
  renderer: THREE.WebGLRenderer,
  grid: LightProbeGridWebGL,
  cubeRT: THREE.WebGLCubeRenderTarget,
): {
  giBytes: Uint8Array | null;
  envBytes: Uint8Array | null;
  manifest: BakedLightingManifest;
} {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const manifest: BakedLightingManifest = {
    version: 1,
    createdAt: new Date().toISOString(),
  };

  let giBytes: Uint8Array | null = null;
  const rt = (grid as unknown as { _renderTarget: THREE.WebGL3DRenderTarget | null })._renderTarget;
  if (rt) {
    const texW = rt.width;
    const texH = rt.height;
    const texD = rt.depth;
    const total = texW * texH * texD * 4;
    const halfOut = new Uint16Array(total);
    const sliceF32 = new Float32Array(texW * texH * 4);
    const sliceU16 = new Uint16Array(texW * texH * 4);

    // Check whether readRenderTargetPixels supports HalfFloat or Float on this GPU
    const useHalfDirect = rt.texture.type === THREE.HalfFloatType;
    for (let z = 0; z < texD; z++) {
      try {
        if (useHalfDirect) {
          renderer.readRenderTargetPixels(rt, 0, 0, texW, texH, sliceU16, undefined, z);
          halfOut.set(sliceU16, z * texW * texH * 4);
        } else {
          renderer.readRenderTargetPixels(rt, 0, 0, texW, texH, sliceF32, undefined, z);
          halfOut.set(encodeFloat32ToHalfArray(sliceF32), z * texW * texH * 4);
        }
      } catch {
        // Fallback through WebGL2 readPixels float
        const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        const props = renderer.properties.get(rt) as { __webglFramebuffer?: WebGLFramebuffer };
        if (props.__webglFramebuffer) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, props.__webglFramebuffer);
          gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, (renderer.properties.get(rt.texture) as { __webglTexture?: WebGLTexture }).__webglTexture!, 0, z);
          gl.readPixels(0, 0, texW, texH, gl.RGBA, gl.HALF_FLOAT, sliceU16);
          halfOut.set(sliceU16, z * texW * texH * 4);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
        }
      }
    }

    giBytes = new Uint8Array(halfOut.buffer.slice(0));
    manifest.gi = {
      file: 'gi-probes.bin',
      width: grid.width,
      height: grid.height,
      depth: grid.depth,
      position: [grid.position.x, grid.position.y, grid.position.z],
      resolution: [grid.resolution.x, grid.resolution.y, grid.resolution.z],
      texWidth: texW,
      texHeight: texH,
      texDepth: texD,
      dataType: 'uint16',
    };
  }

  let envBytes: Uint8Array | null = null;
  const fs = cubeRT.width;
  const faceLen = fs * fs * 4;
  const allFaces = new Uint16Array(faceLen * 6);
  const faceTmp = new Uint16Array(faceLen);
  for (let f = 0; f < 6; f++) {
    renderer.readRenderTargetPixels(cubeRT, 0, 0, fs, fs, faceTmp, f);
    allFaces.set(faceTmp, f * faceLen);
  }
  envBytes = new Uint8Array(allFaces.buffer.slice(0));
  manifest.env = {
    file: 'room-env.bin',
    faceSize: fs,
    dataType: 'uint16',
  };

  return { giBytes, envBytes, manifest };
}

/**
 * Incrementally bakes a LightProbeGridWebGL across frames so the UI stays 100% responsive
 * when prebaked assets are missing.
 */
export async function bakeProbeGridIncremental(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  grid: LightProbeGridWebGL,
  opts: { cubemapSize: number; bounces: number; chunkSize: number; onProgress?: (pct: number) => void; isCancelled?: () => boolean },
): Promise<boolean> {
  const totalProbes = grid.resolution.x * grid.resolution.y * grid.resolution.z;
  const totalPasses = Math.max(1, 1 + opts.bounces);
  const totalWork = totalProbes * totalPasses;
  let done = 0;

  try {
    for (let pass = 0; pass < totalPasses; pass++) {
      for (let start = 0; start < totalProbes; start += opts.chunkSize) {
        if (opts.isCancelled?.()) return false;
        const count = Math.min(opts.chunkSize, totalProbes - start);
        grid.bake(renderer, scene, {
          cubemapSize: opts.cubemapSize,
          near: 0.15,
          far: 16,
          start,
          count,
          pass,
        });
        done += count;
        opts.onProgress?.(Math.min(1, done / totalWork));
        // Yield cleanly to browser paint & keyboard events between tiny chunks
        await new Promise((r) => window.setTimeout(r, 12));
      }
    }
    return true;
  } catch {
    return false;
  }
}
