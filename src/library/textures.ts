import * as THREE from 'three';
import { BOOK_COVER_PALETTE, createRng } from './bookLayout';

export interface PBRTextureSet {
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  bumpMap?: THREE.Texture;
  /** Packed Poly Haven ARM (R=AO, G=Roughness, B=Metalness) or dedicated roughness map */
  roughnessMap?: THREE.Texture;
  aoMap?: THREE.Texture;
}

export interface BookBindingTextures {
  spineMap: THREE.CanvasTexture;
  spineMetalnessMap: THREE.CanvasTexture;
  spineRoughnessMap: THREE.CanvasTexture;
  coverMap: THREE.CanvasTexture;
  coverMetalnessMap: THREE.CanvasTexture;
  coverRoughnessMap: THREE.CanvasTexture;
}

export interface LibraryTexturePack {
  walnut: PBRTextureSet;
  walnutVertical: PBRTextureSet;
  walnutFine: PBRTextureSet;
  walnutMantel: PBRTextureSet;
  floor: PBRTextureSet;
  plaster: PBRTextureSet;
  stone: PBRTextureSet;
  hearthStone: PBRTextureSet;
  fireBrick: PBRTextureSet;
  sootOverlay: THREE.CanvasTexture;
  charcoalEmber: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture };
  bark: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture };
  cableKnit: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture };
  rug: PBRTextureSet;
  woolPile: PBRTextureSet;
  velvet: PBRTextureSet;
  knit: PBRTextureSet;
  linen: PBRTextureSet;
  leather: PBRTextureSet;
  leatherAlt: PBRTextureSet;
  lampShade: THREE.CanvasTexture;
  painting: THREE.CanvasTexture;
  paintingBump: THREE.CanvasTexture;
  openPageLeft: THREE.CanvasTexture;
  openPageRight: THREE.CanvasTexture;
  paperEdge: THREE.CanvasTexture;
  bookBindings: BookBindingTextures[];
  bookLeatherBump: THREE.CanvasTexture;
  brassBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  dustSprite: THREE.CanvasTexture;
  loadedPolyHavenIds: string[];
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture<T extends THREE.Texture>(
  tex: T,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): T {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const hash = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

async function loadImageTex(
  loader: THREE.TextureLoader,
  url: string,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  rotation = 0,
): Promise<THREE.Texture | null> {
  try {
    const tex = await loader.loadAsync(url);
    configureTexture(tex, isColor, anisotropy, repeatX, repeatY, THREE.RepeatWrapping);
    if (rotation !== 0) {
      tex.center.set(0.5, 0.5);
      tex.rotation = rotation;
    }
    return tex;
  } catch {
    return null;
  }
}

async function loadPolyHavenSet(
  loader: THREE.TextureLoader,
  id: string,
  anisotropy: number,
  opts: {
    includeDiffuse?: boolean;
    repeatX?: number;
    repeatY?: number;
    rotation?: number;
  } = {},
): Promise<{ set: PBRTextureSet; ok: boolean; raw: THREE.Texture[] }> {
  const { includeDiffuse = true, repeatX = 1, repeatY = 1, rotation = 0 } = opts;
  const base = `/assets/polyhaven/textures/${id}`;
  const [map, normalMap, arm] = await Promise.all([
    includeDiffuse ? loadImageTex(loader, `${base}/diffuse.jpg`, true, anisotropy, repeatX, repeatY, rotation) : Promise.resolve(null),
    loadImageTex(loader, `${base}/nor_gl.jpg`, false, anisotropy, repeatX, repeatY, rotation),
    loadImageTex(loader, `${base}/arm.jpg`, false, anisotropy, repeatX, repeatY, rotation),
  ]);
  const raw: THREE.Texture[] = [];
  if (map) raw.push(map);
  if (normalMap) raw.push(normalMap);
  if (arm) raw.push(arm);
  const set: PBRTextureSet = {};
  if (map) set.map = map;
  if (normalMap) set.normalMap = normalMap;
  if (arm) {
    set.roughnessMap = arm;
    set.aoMap = arm;
  }
  const ok = Boolean((!includeDiffuse || map) && normalMap);
  return { set, ok, raw };
}

function createPlasterTextures(anisotropy: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);
  const imgCol = ctxCol.createImageData(size, size);
  const imgBump = ctxBump.createImageData(size, size);
  const imgRough = ctxRough.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      const broad = fbm(nx * 3.8, ny * 3.8, 4, 307);
      const trowel = fbm(nx * 9.5 + broad * 0.85, ny * 7.5, 3, 521);
      const grit = valueNoise2D(nx * 130, ny * 130, 881);
      const shade = 0.72 + broad * 0.38 + (trowel - 0.5) * 0.18 + (grit - 0.5) * 0.05;
      const idx = (y * size + x) * 4;

      // Rich muted dark taupe-umber Venetian plaster (recedes quietly behind warm pools)
      imgCol.data[idx] = Math.max(0, Math.min(255, 48 * shade));
      imgCol.data[idx + 1] = Math.max(0, Math.min(255, 36 * shade));
      imgCol.data[idx + 2] = Math.max(0, Math.min(255, 29 * shade));
      imgCol.data[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, (0.44 + trowel * 0.40 + grit * 0.16) * 255));
      imgBump.data[idx] = imgBump.data[idx + 1] = imgBump.data[idx + 2] = bump;
      imgBump.data[idx + 3] = 255;

      const rough = Math.max(165, Math.min(252, (0.82 + (1 - trowel) * 0.14) * 255));
      imgRough.data[idx] = imgRough.data[idx + 1] = imgRough.data[idx + 2] = rough;
      imgRough.data[idx + 3] = 255;
    }
  }
  ctxCol.putImageData(imgCol, 0, 0);
  ctxBump.putImageData(imgBump, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 2.4, 1.5),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), false, anisotropy, 2.4, 1.5),
    roughnessMap: configureTexture(new THREE.CanvasTexture(cRough), false, anisotropy, 2.4, 1.5),
  };
}

function createWalnutMantelTextures(anisotropy: number): PBRTextureSet {
  const w = 1024;
  const h = 256;
  const [cCol, ctxC] = makeCanvas(w, h);
  const [cBmp, ctxB] = makeCanvas(w, h);
  const [cRgh, ctxR] = makeCanvas(w, h);

  const imgC = ctxC.createImageData(w, h);
  const imgB = ctxB.createImageData(w, h);
  const imgR = ctxR.createImageData(w, h);

  const cracks = [
    { y: 0.28, x0: 0.04, x1: 0.42, w: 0.012 },
    { y: 0.62, x0: 0.18, x1: 0.54, w: 0.014 },
    { y: 0.44, x0: 0.48, x1: 0.86, w: 0.011 },
    { y: 0.78, x0: 0.62, x1: 0.96, w: 0.013 },
    { y: 0.16, x0: 0.72, x1: 0.95, w: 0.009 },
  ];

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const warp = fbm(nx * 3.0, ny * 6.0, 3, 211) * 0.18;
      const ring = Math.sin((ny * 26.0 + warp * 14.0) * Math.PI * 0.5);
      const fiber = fbm(nx * 16.0, ny * 72.0, 3, 389);
      const streak = fbm(nx * 4.2, ny * 24.0, 3, 541);
      const grain = 0.50 + ring * 0.22 + (fiber - 0.5) * 0.30 + (streak - 0.5) * 0.20;

      let crackDepth = 0;
      for (const cr of cracks) {
        if (nx >= cr.x0 && nx <= cr.x1) {
          const edge = Math.sin(((nx - cr.x0) / (cr.x1 - cr.x0)) * Math.PI);
          const cy = cr.y + Math.sin(nx * 28.0 + cr.y * 20.0) * 0.014;
          const d = Math.abs(ny - cy) / (cr.w * (0.35 + 0.65 * edge));
          if (d < 1.0) crackDepth = Math.max(crackDepth, (1 - d * d) * edge);
        }
      }

      const shade = Math.max(0.16, grain * (1 - crackDepth * 0.85));
      const idx = (y * w + x) * 4;
      imgC.data[idx] = Math.min(255, Math.round(78 * shade));
      imgC.data[idx + 1] = Math.min(255, Math.round(52 * shade));
      imgC.data[idx + 2] = Math.min(255, Math.round(33 * shade));
      imgC.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, Math.round((grain * 185 + 45) * (1 - crackDepth * 0.92))));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;

      const rv = Math.max(214, Math.min(248, Math.round((0.85 + (1 - grain) * 0.10 + crackDepth * 0.08) * 255)));
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rv;
      imgR.data[idx + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 1.0, 1.0),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBmp), false, anisotropy, 1.0, 1.0),
    roughnessMap: configureTexture(new THREE.CanvasTexture(cRgh), false, anisotropy, 1.0, 1.0),
  };
}

function createFireBrickTextures(anisotropy: number): PBRTextureSet {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size, size);
  const [cBump, ctxBump] = makeCanvas(size, size);
  const rng = createRng(912);

  // Dark recessed refractory mortar joints
  ctxCol.fillStyle = '#201914';
  ctxCol.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#181818';
  ctxBump.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset;
      const y = r * bh;
      const v = 56 + Math.floor(rng() * 34);
      const warm = Math.floor(rng() * 20);
      // Warm terracotta-ochre refractory firebrick (`šamotové tehly`)
      ctxCol.fillStyle = `rgb(${v + 44 + warm}, ${v + 20 + Math.floor(warm * 0.5)}, ${v + 2})`;
      ctxCol.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      for (let p = 0; p < 18; p++) {
        const px = x + 6 + rng() * (bw - 12);
        const py = y + 6 + rng() * (bh - 12);
        ctxCol.fillStyle = rng() > 0.5 ? 'rgba(28, 18, 12, 0.25)' : 'rgba(155, 118, 82, 0.16)';
        ctxCol.fillRect(px, py, 2 + rng() * 5, 2 + rng() * 4);
      }
      const bv = 135 + Math.floor(rng() * 80);
      ctxBump.fillStyle = `rgb(${bv},${bv},${bv})`;
      ctxBump.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    }
  }
  // Smooth organic soot plume (zero straight horizontal seam!)
  const soot = ctxCol.createLinearGradient(0, size, 0, 0);
  soot.addColorStop(0.0, 'rgba(18, 13, 10, 0.24)');
  soot.addColorStop(0.45, 'rgba(12, 9, 7, 0.34)');
  soot.addColorStop(0.82, 'rgba(8, 6, 5, 0.68)');
  soot.addColorStop(1.0, 'rgba(6, 5, 4, 0.88)');
  ctxCol.fillStyle = soot;
  ctxCol.fillRect(0, 0, size, size);

  const plume = ctxCol.createRadialGradient(size * 0.5, size * 0.32, size * 0.08, size * 0.5, size * 0.42, size * 0.52);
  plume.addColorStop(0, 'rgba(6, 5, 4, 0.52)');
  plume.addColorStop(0.55, 'rgba(10, 7, 5, 0.20)');
  plume.addColorStop(1, 'rgba(10, 7, 5, 0)');
  ctxCol.fillStyle = plume;
  ctxCol.fillRect(0, 0, size, size);

  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 1.0, 1.0),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), false, anisotropy, 1.0, 1.0),
  };
}

function createSootOverlayTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 250, 12, 128, 210, 165);
  g.addColorStop(0, 'rgba(12, 9, 7, 0.72)');
  g.addColorStop(0.38, 'rgba(16, 12, 9, 0.42)');
  g.addColorStop(0.75, 'rgba(20, 16, 13, 0.14)');
  g.addColorStop(1, 'rgba(20, 16, 13, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return configureTexture(new THREE.CanvasTexture(c), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping);
}

/**
 * Authentic high-resolution antique Persian/Oriental rug (2048x1536):
 * fine repeating botanical herati motifs, crisp floral vine borders, muted
 * wine-burgundy, deep slate-indigo, aged bronze-ochre, subtle abrash & wool pile.
 */
function createRugTextures(anisotropy: number): PBRTextureSet {
  const w = 2048;
  const h = 1536;
  const [cCol, ctx] = makeCanvas(w, h);
  const [cBump, ctxB] = makeCanvas(w, h);
  const rng = createRng(1792);

  // Deep, faded, antique-washed wine-burgundy ground (muted wool, ZERO bright crimson!)
  ctx.fillStyle = '#472226';
  ctx.fillRect(0, 0, w, h);

  // Outer muted slate-navy guard
  ctx.strokeStyle = '#182032';
  ctx.lineWidth = 68;
  ctx.strokeRect(34, 34, w - 68, h - 68);

  // Muted antique bronze-gold outer guard stripe
  ctx.strokeStyle = '#9e814c';
  ctx.lineWidth = 7;
  ctx.strokeRect(78, 78, w - 156, h - 156);
  ctx.strokeStyle = '#6c5633';
  ctx.lineWidth = 3;
  ctx.strokeRect(94, 94, w - 188, h - 188);

  // Main muted slate-navy floral vine border
  ctx.strokeStyle = '#1f283d';
  ctx.lineWidth = 140;
  ctx.strokeRect(168, 168, w - 336, h - 336);

  const drawRosette = (cx: number, cy: number, r: number, primary: string, sec: string, center: string) => {
    ctx.fillStyle = primary;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56, r * 0.42, r * 0.19, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = sec;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = center;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  };

  // Continuous fine border vine + alternating muted rosettes
  ctx.strokeStyle = 'rgba(170, 142, 90, 0.62)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  for (let x = 168; x <= w - 168; x += 12) {
    const yy = 168 + Math.sin(x * 0.045) * 28;
    if (x === 168) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();
  ctx.beginPath();
  for (let x = 168; x <= w - 168; x += 12) {
    const yy = h - 168 + Math.sin(x * 0.045) * 28;
    if (x === 168) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();

  for (let x = 230; x <= w - 230; x += 68) {
    const alt = Math.floor(x / 68) % 2 === 0;
    drawRosette(x, 168, 22, alt ? '#663135' : '#947846', '#ad9058', '#bfa36c');
    drawRosette(x, h - 168, 22, alt ? '#947846' : '#663135', '#ad9058', '#bfa36c');
  }
  for (let y = 238; y <= h - 238; y += 68) {
    const alt = Math.floor(y / 68) % 2 === 0;
    drawRosette(168, y, 22, alt ? '#663135' : '#947846', '#ad9058', '#bfa36c');
    drawRosette(w - 168, y, 22, alt ? '#947846' : '#663135', '#ad9058', '#bfa36c');
  }

  // Twin fine inner guard stripes with muted gold dots
  ctx.strokeStyle = '#9e814c';
  ctx.lineWidth = 6.5;
  ctx.strokeRect(244, 244, w - 488, h - 488);
  ctx.strokeStyle = '#361b1e';
  ctx.lineWidth = 22;
  ctx.strokeRect(264, 264, w - 528, h - 528);
  ctx.fillStyle = '#b0935d';
  for (let x = 280; x <= w - 280; x += 28) {
    ctx.beginPath(); ctx.arc(x, 264, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, h - 264, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  for (let y = 280; y <= h - 280; y += 28) {
    ctx.beginPath(); ctx.arc(264, y, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(w - 264, y, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#927645';
  ctx.lineWidth = 5;
  ctx.strokeRect(284, 284, w - 568, h - 568);

  // Readable muted antique gold-and-navy herati lattice field motif
  for (let y = 324; y < h - 324; y += 44) {
    for (let x = 324; x < w - 324; x += 44) {
      const offX = ((y - 324) / 44) % 2 === 0 ? 0 : 22;
      const px = x + offX;
      if (px > w - 324) continue;
      ctx.strokeStyle = 'rgba(170, 140, 86, 0.36)';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(px, y - 16);
      ctx.lineTo(px + 16, y);
      ctx.lineTo(px, y + 16);
      ctx.lineTo(px - 16, y);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 118, 68, 0.44)';
      ctx.beginPath(); ctx.ellipse(px - 10, y - 10, 5.0, 2.2, -0.7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(px + 10, y + 10, 5.0, 2.2, -0.7, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = 'rgba(182, 152, 94, 0.52)';
      ctx.beginPath(); ctx.arc(px, y, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(31, 40, 61, 0.72)';
      ctx.beginPath(); ctx.arc(px, y, 2.1, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Muted slate-navy corner spandrels
  const drawSpandrel = (sx: number, sy: number, dx: number, dy: number) => {
    ctx.fillStyle = '#1f283d';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + dx * 280, sy);
    ctx.quadraticCurveTo(sx + dx * 180, sy + dy * 90, sx + dx * 96, sy + dy * 136);
    ctx.quadraticCurveTo(sx + dx * 52, sy + dy * 188, sx, sy + dy * 230);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#9e814c';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    drawRosette(sx + dx * 64, sy + dy * 64, 24, '#663135', '#b0935d', '#182032');
  };
  drawSpandrel(294, 294, 1, 1);
  drawSpandrel(w - 294, 294, -1, 1);
  drawSpandrel(294, h - 294, 1, -1);
  drawSpandrel(w - 294, h - 294, -1, -1);

  // Refined antique scalloped oval central medallion (faded wine + muted navy + antique gold)
  const cx = w / 2;
  const cy = h / 2;
  const drawOvalMedallion = (rx: number, ry: number, lobes: number, fill: string, stroke: string, sw: number) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      const scallop = 1 + Math.sin(a * lobes) * 0.036;
      const px = cx + Math.cos(a) * rx * scallop;
      const py = cy + Math.sin(a) * ry * scallop;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = sw;
    ctx.stroke();
  };
  drawOvalMedallion(310, 212, 20, '#1f283d', '#9e814c', 6);
  drawOvalMedallion(256, 174, 16, '#50262a', '#b0935d', 4);
  drawOvalMedallion(164, 108, 12, '#182032', '#9e814c', 3.5);
  drawRosette(cx, cy, 62, '#6c3438', '#b4965f', '#1f283d');

  // Delicate pendant finials on horizontal axis
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#1f283d';
    ctx.beginPath();
    ctx.moveTo(cx + dir * 304, cy);
    ctx.quadraticCurveTo(cx + dir * 365, cy - 48, cx + dir * 412, cy);
    ctx.quadraticCurveTo(cx + dir * 365, cy + 48, cx + dir * 304, cy);
    ctx.fill();
    ctx.strokeStyle = '#9e814c';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  // Woven knot micro-texture + soft antique faded wear (worn wool patches, matte!)
  const img = ctx.getImageData(0, 0, w, h);
  const bImg = ctxB.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const weft = (y % 3 === 0 ? 1 : 0) * 9;
    const abrashBand = Math.sin(y * 0.015 + Math.sin(y * 0.005) * 1.8) * 4;
    for (let x = 0; x < w; x++) {
      const warp = (x % 3 === 0 ? 1 : 0) * 9;
      const idx = (y * w + x) * 4;
      const knot = ((x + y) % 2 === 0 ? 4 : -4) + (valueNoise2D(x * 0.45, y * 0.45, 313) * 12 - 6);
      // Soft faded worn traffic areas blending toward dusty taupe-wool
      const wear = Math.max(0, fbm(x * 0.0028, y * 0.0028, 3, 733) - 0.50) * 0.56;
      const fade = 0.86 + valueNoise2D(x * 0.005, y * 0.005, 419) * 0.16;

      const r = img.data[idx] * fade + abrashBand + knot - weft * 0.25;
      const g = img.data[idx + 1] * fade + abrashBand * 0.65 + knot - weft * 0.2;
      const b = img.data[idx + 2] * fade + abrashBand * 0.45 + knot - weft * 0.15;
      img.data[idx] = Math.max(0, Math.min(255, r * (1 - wear) + 108 * wear));
      img.data[idx + 1] = Math.max(0, Math.min(255, g * (1 - wear) + 94 * wear));
      img.data[idx + 2] = Math.max(0, Math.min(255, b * (1 - wear) + 82 * wear));

      const bv = Math.max(0, Math.min(255, 120 + weft * 3 + warp * 3 + knot * 1.8 - wear * 42));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  for (let i = 0; i < 1200; i++) {
    const px = Math.floor(rng() * w);
    const py = Math.floor(rng() * h);
    const idx = (py * w + px) * 4;
    img.data[idx] = Math.min(255, img.data[idx] + 16);
    img.data[idx + 1] = Math.min(255, img.data[idx + 1] + 13);
    img.data[idx + 2] = Math.min(255, img.data[idx + 2] + 9);
  }
  ctx.putImageData(img, 0, 0);
  ctxB.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBump), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
  };
}

/**
 * Cracked blackened charcoal & glowing orange-amber fissure ember textures (never pink!).
 */
function createCharcoalEmberTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const s = 512;
  const [cAlb, ctxA] = makeCanvas(s, s);
  const [cEmi, ctxE] = makeCanvas(s, s);
  const [cBmp, ctxB] = makeCanvas(s, s);
  const aImg = ctxA.createImageData(s, s);
  const eImg = ctxE.createImageData(s, s);
  const bImg = ctxB.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const n1 = fbm(x * 0.022, y * 0.022, 4, 17);
      const n2 = fbm(x * 0.075, y * 0.075, 3, 91);
      // Ridged Voronoi-like cracks where heat glows bright amber-gold
      const crack = Math.pow(Math.max(0, 1 - Math.abs(n1 - 0.5) * 8.5), 2.1);
      const fineCrack = Math.pow(Math.max(0, 1 - Math.abs(n2 - 0.5) * 7.0), 2.6) * 0.65;
      const glow = Math.min(1, crack + fineCrack * (0.4 + 0.6 * n1));
      const ash = Math.max(0, (n2 - 0.62) * 2.2) * (1 - glow);

      // Dark charred charcoal albedo with pale grey wood ash patches
      const baseC = 14 + n2 * 18 + ash * 68;
      aImg.data[i] = Math.min(255, baseC);
      aImg.data[i + 1] = Math.min(255, baseC * 0.96);
      aImg.data[i + 2] = Math.min(255, baseC * 0.92);
      aImg.data[i + 3] = 255;

      // Glowing yellow-amber fissures (zero pink!)
      const eR = glow * 255;
      const eG = Math.pow(glow, 1.35) * 165;
      const eB = Math.pow(glow, 2.8) * 32;
      eImg.data[i] = Math.min(255, eR);
      eImg.data[i + 1] = Math.min(255, eG);
      eImg.data[i + 2] = Math.min(255, eB);
      eImg.data[i + 3] = 255;

      const bv = Math.max(0, Math.min(255, 195 - glow * 160 + (n2 - 0.5) * 55));
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
      bImg.data[i + 3] = 255;
    }
  }
  ctxA.putImageData(aImg, 0, 0);
  ctxE.putImageData(eImg, 0, 0);
  ctxB.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(cAlb), true, anisotropy, 1, 1),
    emissiveMap: configureTexture(new THREE.CanvasTexture(cEmi), true, anisotropy, 1, 1),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBmp), false, anisotropy, 1, 1),
  };
}

/**
 * Deeply furrowed dark oak bark texture for firewood logs.
 */
function createBarkTextures(anisotropy: number): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const s = 512;
  const [cCol, ctxC] = makeCanvas(s, s);
  const [cBmp, ctxB] = makeCanvas(s, s);
  const cImg = ctxC.createImageData(s, s);
  const bImg = ctxB.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const warp = fbm(x * 0.02, y * 0.01, 2, 11) * 14;
      const ridge = Math.abs(Math.sin((x + warp) * 0.24));
      const detail = fbm(x * 0.08, y * 0.018, 4, 29);
      const h = ridge * 0.62 + detail * 0.38;
      // Rich charred dark brown-charcoal oak bark
      cImg.data[i] = 22 + h * 46;
      cImg.data[i + 1] = 17 + h * 34;
      cImg.data[i + 2] = 14 + h * 26;
      cImg.data[i + 3] = 255;

      const bv = Math.max(0, Math.min(255, h * 245));
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
      bImg.data[i + 3] = 255;
    }
  }
  ctxC.putImageData(cImg, 0, 0);
  ctxB.putImageData(bImg, 0, 0);
  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 2, 1),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBmp), false, anisotropy, 2, 1),
  };
}

/**
 * Chunky braided cable-knit wool blanket texture (warm cream-oatmeal-taupe, vrkočový vzor).
 */
function createCableKnitTextures(anisotropy: number): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const s = 512;
  const [cCol, ctxC] = makeCanvas(s, s);
  const [cBmp, ctxB] = makeCanvas(s, s);
  const cImg = ctxC.createImageData(s, s);
  const bImg = ctxB.createImageData(s, s);

  for (let y = 0; y < s; y++) {
    const vy = (y / s) * Math.PI * 16;
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const u = (x / s) * 6; // 6 wide cable columns across wrap
      const colPhase = u % 1;
      const isCable = colPhase > 0.14 && colPhase < 0.86;
      const cx = (colPhase - 0.5) / 0.36;

      let h = 0.25;
      if (isCable) {
        // Intertwining twin cable braid twist
        const s1 = Math.sin(vy * 0.5) * 0.42;
        const s2 = -s1;
        const d1 = Math.abs(cx - s1);
        const d2 = Math.abs(cx - s2);
        const strand1 = Math.max(0, 1 - d1 * 2.15);
        const strand2 = Math.max(0, 1 - d2 * 2.15);
        const weave = 0.5 + 0.5 * Math.cos(vy * 0.5 + (strand1 > strand2 ? 0 : Math.PI));
        const stitch = 0.82 + 0.18 * Math.sin(vy * 3.0 + (cx * 5.0));
        h = Math.max(strand1 * (0.72 + 0.28 * weave), strand2 * (0.72 + 0.28 * (1 - weave))) * stitch;
      } else {
        // Recessed rib purl trough between cable braids
        h = 0.16 + 0.14 * Math.abs(Math.sin(vy * 1.5)) + 0.08 * Math.cos(colPhase * Math.PI * 8);
      }
      const fuzz = (valueNoise2D(x * 0.65, y * 0.65, 55) - 0.5) * 0.10;
      const v = Math.max(0, Math.min(1, h + fuzz));

      // Warm cream-to-oatmeal-taupe wool (never harsh clinical white!)
      cImg.data[i] = 104 + v * 98;
      cImg.data[i + 1] = 88 + v * 82;
      cImg.data[i + 2] = 70 + v * 62;
      cImg.data[i + 3] = 255;

      const bv = Math.max(0, Math.min(255, v * 255));
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
      bImg.data[i + 3] = 255;
    }
  }
  ctxC.putImageData(cImg, 0, 0);
  ctxB.putImageData(bImg, 0, 0);
  return {
    map: configureTexture(new THREE.CanvasTexture(cCol), true, anisotropy, 2.2, 2.8),
    bumpMap: configureTexture(new THREE.CanvasTexture(cBmp), false, anisotropy, 2.2, 2.8),
  };
}

function createLampShadeTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c6a477');
  grad.addColorStop(0.26, '#ebd2ae');
  grad.addColorStop(0.54, '#fae6c6');
  grad.addColorStop(0.84, '#dfbe8f');
  grad.addColorStop(1, '#aa8659');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = `rgba(98, 72, 42, ${0.035 + (y % 6 === 0 ? 0.03 : 0)})`;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let x = 0; x < 512; x += 24) {
    const p = ctx.createLinearGradient(x, 0, x + 24, 0);
    p.addColorStop(0, 'rgba(72, 48, 26, 0.11)');
    p.addColorStop(0.5, 'rgba(255, 246, 224, 0.09)');
    p.addColorStop(1, 'rgba(72, 48, 26, 0.11)');
    ctx.fillStyle = p;
    ctx.fillRect(x, 0, 24, 256);
  }
  return configureTexture(new THREE.CanvasTexture(c), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping);
}

/**
 * Rich 19th-century Hudson-River-inspired autumn twilight oil painting:
 * layered misty mountain ridges, glowing amber dusk clouds, winding river reflection,
 * dark golden-brown forest foreground, craquelure & impasto brushstrokes.
 */
function createPaintingTextures(anisotropy: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const w = 512;
  const h = 640;
  const [c, ctx] = makeCanvas(w, h);
  const [cb, ctxB] = makeCanvas(w, h);
  const rng = createRng(1874);

  // Luminous muted twilight sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#1e252c');
  sky.addColorStop(0.28, '#363a3b');
  sky.addColorStop(0.56, '#6e604b');
  sky.addColorStop(0.78, '#a48358');
  sky.addColorStop(1, '#c99f69');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sun-behind-clouds warm atmospheric break
  const breakGlow = ctx.createRadialGradient(w * 0.56, h * 0.48, 12, w * 0.56, h * 0.48, 220);
  breakGlow.addColorStop(0, 'rgba(246, 224, 172, 0.65)');
  breakGlow.addColorStop(0.35, 'rgba(198, 158, 102, 0.32)');
  breakGlow.addColorStop(1, 'rgba(40, 34, 28, 0)');
  ctx.fillStyle = breakGlow;
  ctx.fillRect(0, 0, w, h * 0.72);

  // Billowing classical painterly clouds
  for (let i = 0; i < 85; i++) {
    const cx = rng() * w;
    const cy = rng() * h * 0.52;
    const rx = 38 + rng() * 115;
    const ry = 10 + rng() * 30;
    const bright = 58 + Math.floor(rng() * 88);
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, `rgba(${bright + 34}, ${bright + 18}, ${bright - 4}, 0.16)`);
    g.addColorStop(1, 'rgba(28, 26, 24, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Three layered hazy mountain silhouettes receding in distance
  const layers: Array<[number, string, number]> = [
    [0.54, '#564d42', 0.06],
    [0.59, '#39322a', 0.08],
    [0.64, '#241f18', 0.07],
  ];
  for (const [baseY, col, amp] of layers) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) {
      const y = h * (baseY + Math.sin(x * 0.011 + baseY * 22) * amp + (fbm(x * 0.01, baseY * 10, 3, 412) - 0.5) * 0.08);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  // Winding dusk river reflecting amber sky
  ctx.fillStyle = '#2e2922';
  ctx.fillRect(0, h * 0.64, w, h * 0.36);

  const river = ctx.createLinearGradient(0, h * 0.64, 0, h * 0.94);
  river.addColorStop(0, '#c09c6a');
  river.addColorStop(0.38, '#7a6346');
  river.addColorStop(1, '#261f18');
  ctx.fillStyle = river;
  ctx.beginPath();
  ctx.moveTo(w * 0.44, h * 0.64);
  ctx.bezierCurveTo(w * 0.58, h * 0.68, w * 0.32, h * 0.78, w * 0.54, h * 0.95);
  ctx.lineTo(w * 0.80, h * 0.95);
  ctx.bezierCurveTo(w * 0.56, h * 0.78, w * 0.76, h * 0.68, w * 0.62, h * 0.64);
  ctx.closePath();
  ctx.fill();

  // Shimmering painted ripples
  for (let i = 0; i < 42; i++) {
    const ry = h * 0.65 + i * 5.8;
    ctx.fillStyle = `rgba(240, 214, 156, ${0.28 - i * 0.005})`;
    ctx.fillRect(w * 0.46 + (rng() - 0.5) * 85, ry, 18 + rng() * 38, 1.8);
  }

  // Left & right atmospheric dark autumn woodland banks (soft horizontal brushwork, zero cartoon circles!)
  const paintBank = (leftSide: boolean) => {
    ctx.fillStyle = '#15100c';
    ctx.beginPath();
    if (leftSide) {
      ctx.moveTo(0, h * 0.56);
      ctx.bezierCurveTo(w * 0.24, h * 0.62, w * 0.36, h * 0.74, w * 0.46, h);
      ctx.lineTo(0, h);
    } else {
      ctx.moveTo(w, h * 0.52);
      ctx.bezierCurveTo(w * 0.78, h * 0.60, w * 0.68, h * 0.76, w * 0.62, h);
      ctx.lineTo(w, h);
    }
    ctx.closePath();
    ctx.fill();

    // Tall slender moody cypress & oak trunks fading into dusk haze
    const trunkCount = leftSide ? 5 : 4;
    for (let t = 0; t < trunkCount; t++) {
      const tx = leftSide ? w * (0.04 + t * 0.068) : w * (0.72 + t * 0.072);
      const topY = h * (0.24 + rng() * 0.24);
      const baseY = h * (0.64 + rng() * 0.16);
      ctx.strokeStyle = '#140f0b';
      ctx.lineWidth = 3 + rng() * 4;
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.quadraticCurveTo(tx + (rng() - 0.5) * 18, (topY + baseY) * 0.5, tx + (rng() - 0.5) * 12, topY);
      ctx.stroke();

      // Soft feathered painterly leaf-dab clusters (small overlapping rotated ellipses)
      const palette = ['#262013', '#3b2b16', '#4d3219', '#1c170f', '#2f2515'];
      for (let d = 0; d < 28; d++) {
        const dx = tx + (rng() - 0.5) * 48;
        const dy = topY + rng() * (baseY - topY) * 0.58;
        ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
        ctx.globalAlpha = 0.28 + rng() * 0.32;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate((rng() - 0.5) * 0.9);
        ctx.beginPath();
        ctx.ellipse(0, 0, 14 + rng() * 18, 4 + rng() * 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  };
  paintBank(true);
  paintBank(false);

  // Subtle impasto brushstrokes & aged varnish weave
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, w, h);
  for (let i = 0; i < 820; i++) {
    const bx = rng() * w;
    const by = rng() * h;
    const blen = 8 + rng() * 26;
    const ang = (rng() - 0.5) * 0.45;
    ctx.strokeStyle = `rgba(${rng() > 0.45 ? 236 : 16}, ${rng() > 0.45 ? 208 : 12}, ${rng() > 0.45 ? 160 : 8}, 0.042)`;
    ctx.lineWidth = 1.8 + rng() * 3.8;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang) * blen, by + Math.sin(ang) * blen);
    ctx.stroke();

    const bv = 104 + Math.floor(rng() * 68);
    ctxB.strokeStyle = `rgba(${bv},${bv},${bv},0.35)`;
    ctxB.lineWidth = 1.8 + rng() * 3;
    ctxB.beginPath();
    ctxB.moveTo(bx, by);
    ctxB.lineTo(bx + Math.cos(ang) * blen, by + Math.sin(ang) * blen);
    ctxB.stroke();
  }

  // Aged amber gallery glaze vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.24, w * 0.5, h * 0.5, h * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(14, 10, 7, 0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  return {
    map: configureTexture(new THREE.CanvasTexture(c), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    bump: configureTexture(new THREE.CanvasTexture(cb), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
  };
}

function createOpenBookPageTexture(anisotropy: number, isRight: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 1280;
  const [c, ctx] = makeCanvas(w, h);
  ctx.fillStyle = '#eadec2';
  ctx.fillRect(0, 0, w, h);

  const rng = createRng(isRight ? 202 : 101);
  // Subtle laid-paper fiber texture & age toning
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(138, 108, 70, ${rng() * 0.045})`;
    ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 16, 2);
  }
  const edgeVig = ctx.createRadialGradient(w / 2, h / 2, w * 0.34, w / 2, h / 2, w * 0.78);
  edgeVig.addColorStop(0, 'rgba(130, 96, 56, 0)');
  edgeVig.addColorStop(1, 'rgba(110, 78, 42, 0.22)');
  ctx.fillStyle = edgeVig;
  ctx.fillRect(0, 0, w, h);

  const gutter = isRight
    ? ctx.createLinearGradient(0, 0, 170, 0)
    : ctx.createLinearGradient(w, 0, w - 170, 0);
  gutter.addColorStop(0, 'rgba(32, 20, 12, 0.52)');
  gutter.addColorStop(0.5, 'rgba(64, 42, 24, 0.14)');
  gutter.addColorStop(1, 'rgba(64, 42, 24, 0)');
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(54, 36, 22, 0.72)';
  ctx.font = 'italic 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(isRight ? 'Kapitola III · Večer pri okne' : 'Jesenné poznámky', w / 2, 118);
  ctx.fillRect(156, 142, w - 312, 2);

  if (!isRight) {
    ctx.fillStyle = '#5e2319';
    ctx.font = 'bold 124px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('N', 124, 304);
  }

  const lines = isRight
    ? [
        'dážď tíško kreslil tenké čiary',
        'po vysokom skle a v kozube sa',
        'pomaly menilo drevo na tichú',
        'žiaru. Nikam sa netreba ponáhľať.',
        'Staré knihy majú svoju trpezlivosť',
        'a pamätajú si dlhé večery tých,',
        'ktorí tu pred nami sedeli.',
        '',
        'Oheň dýchal jantárovým svetlom',
        'po chrbtoch zväzkov a po orechu',
        'knižníc. Na stolíku ešte hriala',
        'šálka čaju so stúpajúcou parou.',
        'Hodiny na rímse odmeriavali čas',
        'tak potichu, že ho bolo cítiť',
        'len v šuchote obrátenej strany.',
        '',
        'Nadýchni sa. Chvíľu zostaň.',
        'Práve toto je miesto, kam sa',
        'človek rád vracia po dlhom dni.',
      ]
    : [
        'iekedy stačí len chvíľa ticha,',
        'aby sa celý dom upokojil a',
        'spomalil. Za oknom sa zotmelo',
        'skoro a chladný vietor roznášal',
        'vôňu mokrého lístia po záhrade.',
        '',
        'V čitárni však horelo svetlo',
        'lampy a oheň v kamennom kozube',
        'vrhal mäkké odlesky na koberec.',
        'Všetky zväzky čakali na svoje',
        'police bez náhlenia, s jemným',
        'zlatým písmom na koženom chrbte.',
        '',
        'Kto tu čítal pred chvíľou,',
        'nechal si založenú stranu',
        'bordovou stužkou a zložil',
        'okuliare hneď vedľa šálky.',
        'O chvíľu sa vráti späť.',
      ];

  ctx.fillStyle = 'rgba(38, 25, 16, 0.80)';
  ctx.font = '32px Georgia, serif';
  ctx.textAlign = 'left';
  lines.forEach((txt, i) => {
    const indent = !isRight && i < 3 ? 114 : 0;
    ctx.fillText(txt, 130 + indent, 224 + i * 48);
  });

  // Page number & ornamental flourish
  ctx.fillStyle = 'rgba(66, 44, 26, 0.65)';
  ctx.font = 'italic 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(isRight ? '43' : '42', w / 2, h - 78);

  return configureTexture(new THREE.CanvasTexture(c), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping);
}

function createPaperEdgeTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#dfd0ad';
  ctx.fillRect(0, 0, 128, 256);
  for (let x = 0; x < 128; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(92, 70, 42, 0.24)' : 'rgba(255, 246, 220, 0.16)';
    ctx.fillRect(x, 0, 1, 256);
  }
  return configureTexture(new THREE.CanvasTexture(c), true, anisotropy);
}

/**
 * Generates paired albedo + metallic + roughness maps for each book spine and cover
 * so gold leaf stamping ONLY glints metallic at specular angles while leather/cloth stays matte.
 */
function createBookBindingTextures(anisotropy: number, paletteIdx: number): BookBindingTextures {
  const pal = BOOK_COVER_PALETTE[paletteIdx % BOOK_COVER_PALETTE.length];
  const rng = createRng(500 + paletteIdx * 37);

  // ---- Spine (128x512) ----
  const [sc, sCtx] = makeCanvas(128, 512);
  const [sm, smCtx] = makeCanvas(128, 512);
  const [sr, srCtx] = makeCanvas(128, 512);

  sCtx.fillStyle = pal.base;
  sCtx.fillRect(0, 0, 128, 512);

  // Leather/cloth base is non-metallic, rough (glossy foil drawn white in metalness, dark in roughness)
  smCtx.fillStyle = '#050505';
  smCtx.fillRect(0, 0, 128, 512);
  const baseRoughVal = pal.isCloth ? '#e0e0e0' : '#a8a8a8';
  srCtx.fillStyle = baseRoughVal;
  srCtx.fillRect(0, 0, 128, 512);

  // Curvature shading along rounded spine
  const shade = sCtx.createLinearGradient(0, 0, 128, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.44)');
  shade.addColorStop(0.20, 'rgba(255,240,210,0.06)');
  shade.addColorStop(0.50, 'rgba(255,244,220,0.13)');
  shade.addColorStop(0.80, 'rgba(0,0,0,0.10)');
  shade.addColorStop(1, 'rgba(0,0,0,0.48)');
  sCtx.fillStyle = shade;
  sCtx.fillRect(0, 0, 128, 512);

  // Raised cord bands + subtle gold fillets
  const bands = paletteIdx % 3 === 0 ? [60, 152, 256, 360, 446] : [66, 170, 342, 440];
  for (const by of bands) {
    sCtx.fillStyle = 'rgba(0,0,0,0.40)';
    sCtx.fillRect(0, by + 5, 128, 7);
    sCtx.fillStyle = 'rgba(255,235,200,0.15)';
    sCtx.fillRect(0, by - 5, 128, 4);

    if (paletteIdx % 4 !== 3) {
      // Gold-leaf fillets (metallic glint!)
      sCtx.fillStyle = pal.accent;
      sCtx.fillRect(10, by - 10, 108, 2.5);
      sCtx.fillRect(10, by + 12, 108, 2.5);
      smCtx.fillStyle = '#dcdcdc';
      smCtx.fillRect(10, by - 10, 108, 2.5);
      smCtx.fillRect(10, by + 12, 108, 2.5);
      srCtx.fillStyle = '#484848';
      srCtx.fillRect(10, by - 10, 108, 2.5);
      srCtx.fillRect(10, by + 12, 108, 2.5);
    }
  }

  // Spine title plate
  sCtx.fillStyle = pal.isCloth ? 'rgba(22, 16, 12, 0.30)' : 'rgba(18, 10, 8, 0.42)';
  sCtx.fillRect(18, 88, 92, 52);
  sCtx.strokeStyle = pal.accent;
  sCtx.lineWidth = 2;
  sCtx.strokeRect(20, 90, 88, 48);
  smCtx.strokeStyle = '#c8c8c8';
  smCtx.lineWidth = 2;
  smCtx.strokeRect(20, 90, 88, 48);
  srCtx.strokeStyle = '#4f4f4f';
  srCtx.lineWidth = 2;
  srCtx.strokeRect(20, 90, 88, 48);

  // Faux classic gilded title lines
  sCtx.fillStyle = pal.spineText;
  sCtx.fillRect(30, 105, 68, 4.5);
  sCtx.fillRect(38, 118, 52, 3.2);
  smCtx.fillStyle = '#d4d4d4';
  smCtx.fillRect(30, 105, 68, 4.5);
  smCtx.fillRect(38, 118, 52, 3.2);
  srCtx.fillStyle = '#424242';
  srCtx.fillRect(30, 105, 68, 4.5);
  srCtx.fillRect(38, 118, 52, 3.2);

  // Worn pale scuffs along head, tail & edges
  for (let i = 0; i < 85; i++) {
    sCtx.fillStyle = `rgba(195, 170, 132, ${rng() * 0.14})`;
    const edgeY = i < 24 ? rng() * 34 : i < 48 ? 478 + rng() * 34 : rng() * 512;
    sCtx.fillRect(rng() * 128, edgeY, 3 + rng() * 8, 1 + rng() * 2);
  }

  // ---- Cover (384x512) ----
  const [cc, cCtx] = makeCanvas(384, 512);
  const [cm, cmCtx] = makeCanvas(384, 512);
  const [cr, crCtx] = makeCanvas(384, 512);

  cCtx.fillStyle = pal.base;
  cCtx.fillRect(0, 0, 384, 512);
  cmCtx.fillStyle = '#050505';
  cmCtx.fillRect(0, 0, 384, 512);
  crCtx.fillStyle = baseRoughVal;
  crCtx.fillRect(0, 0, 384, 512);

  const v = cCtx.createRadialGradient(192, 240, 40, 192, 256, 320);
  v.addColorStop(0, 'rgba(255,240,210,0.08)');
  v.addColorStop(1, 'rgba(0,0,0,0.44)');
  cCtx.fillStyle = v;
  cCtx.fillRect(0, 0, 384, 512);

  // Subtle gold-foil border & emblem drawn on albedo + metalness + roughness
  const drawFoil = (drawFn: (ctx: CanvasRenderingContext2D) => void) => {
    drawFn(cCtx);
    drawFn(cmCtx);
    drawFn(crCtx);
  };
  drawFoil((ctx) => {
    ctx.strokeStyle = ctx === cCtx ? pal.accent : ctx === cmCtx ? '#d8d8d8' : '#454545';
    ctx.fillStyle = ctx === cCtx ? pal.accent : ctx === cmCtx ? '#d8d8d8' : '#454545';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(26, 28, 332, 456);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(38, 40, 308, 432);

    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(192, 264, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(192, 264, 48, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const len = i % 2 === 0 ? 44 : 28;
      ctx.beginPath();
      ctx.moveTo(192 + Math.cos(a) * 14, 264 + Math.sin(a) * 14);
      ctx.lineTo(192 + Math.cos(a) * len, 264 + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(192, 264, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  // Worn cover corners
  for (const [kx, ky] of [[0, 0], [384, 0], [0, 512], [384, 512]]) {
    const cg = cCtx.createRadialGradient(kx, ky, 4, kx, ky, 38);
    cg.addColorStop(0, 'rgba(165, 138, 102, 0.34)');
    cg.addColorStop(1, 'rgba(165, 138, 102, 0)');
    cCtx.fillStyle = cg;
    cCtx.fillRect(Math.max(0, kx - 40), Math.max(0, ky - 40), 40, 40);
  }

  return {
    spineMap: configureTexture(new THREE.CanvasTexture(sc), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    spineMetalnessMap: configureTexture(new THREE.CanvasTexture(sm), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    spineRoughnessMap: configureTexture(new THREE.CanvasTexture(sr), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    coverMap: configureTexture(new THREE.CanvasTexture(cc), true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    coverMetalnessMap: configureTexture(new THREE.CanvasTexture(cm), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
    coverRoughnessMap: configureTexture(new THREE.CanvasTexture(cr), false, anisotropy, 1, 1, THREE.ClampToEdgeWrapping),
  };
}

function createLeatherBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pebble = valueNoise2D(x * 0.38, y * 0.38, 991);
      const fine = valueNoise2D(x * 0.95, y * 0.95, 997);
      const bv = Math.max(0, Math.min(255, Math.round((pebble * 0.65 + fine * 0.35) * 255)));
      const idx = (y * size + x) * 4;
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = bv;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(new THREE.CanvasTexture(c), false, anisotropy, 2, 2);
}

function createRadialTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Loads real CC0 Poly Haven PBR texture scans locally from /assets/polyhaven/textures/
 * and pairs them with high-resolution procedural antique Persian rug, oil painting,
 * book foil masks, and open book pages.
 */
export async function loadLibraryTextures(anisotropy: number): Promise<LibraryTexturePack> {
  const loader = new THREE.TextureLoader();
  const loadedPolyHavenIds: string[] = [];
  const rawList: THREE.Texture[] = [];

  const [
    walnutRes,
    walnutVertRes,
    walnutFineRes,
    floorRes,
    stoneRes,
    hearthRes,
    velvetRes,
    knitRes,
    woolRes,
    linenRes,
    leatherRes,
    leatherAltRes,
  ] = await Promise.all([
    loadPolyHavenSet(loader, 'smoked_walnut_veneer', anisotropy, { repeatX: 1.4, repeatY: 1.4, rotation: 0 }),
    loadPolyHavenSet(loader, 'smoked_walnut_veneer', anisotropy, { repeatX: 1.0, repeatY: 2.0, rotation: Math.PI / 2 }),
    loadPolyHavenSet(loader, 'black_walnut_veneer_01', anisotropy, { repeatX: 1.8, repeatY: 1.8 }),
    loadPolyHavenSet(loader, 'old_wooden_floor_01', anisotropy, { repeatX: 2.6, repeatY: 2.8 }),
    loadPolyHavenSet(loader, 'castle_wall_varriation', anisotropy, { repeatX: 1.0, repeatY: 1.0 }),
    loadPolyHavenSet(loader, 'byzantine_stone_wall', anisotropy, { repeatX: 1.0, repeatY: 1.0 }),
    // Only normal + ARM for velvet so brown/ochre/burgundy tints never multiply with bright raspberry scan albedo
    loadPolyHavenSet(loader, 'velour_velvet', anisotropy, { includeDiffuse: false, repeatX: 3.5, repeatY: 3.5 }),
    loadPolyHavenSet(loader, 'knitted_fleece', anisotropy, { repeatX: 3.2, repeatY: 3.2 }),
    loadPolyHavenSet(loader, 'wool_boucle', anisotropy, { includeDiffuse: false, repeatX: 9.0, repeatY: 7.0 }),
    loadPolyHavenSet(loader, 'rough_linen', anisotropy, { repeatX: 2.4, repeatY: 2.4 }),
    loadPolyHavenSet(loader, 'brown_leather', anisotropy, { includeDiffuse: false, repeatX: 2.2, repeatY: 2.2 }),
    loadPolyHavenSet(loader, 'fabric_leather_01', anisotropy, { includeDiffuse: false, repeatX: 2.2, repeatY: 2.2 }),
  ]);

  const register = (id: string, res: { ok: boolean; raw: THREE.Texture[] }) => {
    rawList.push(...res.raw);
    if (res.ok && !loadedPolyHavenIds.includes(id)) loadedPolyHavenIds.push(id);
  };
  register('smoked_walnut_veneer', walnutRes);
  rawList.push(...walnutVertRes.raw);
  register('black_walnut_veneer_01', walnutFineRes);
  register('old_wooden_floor_01', floorRes);
  register('castle_wall_varriation', stoneRes);
  register('byzantine_stone_wall', hearthRes);
  register('velour_velvet', velvetRes);
  register('knitted_fleece', knitRes);
  register('wool_boucle', woolRes);
  register('rough_linen', linenRes);
  register('brown_leather', leatherRes);
  register('fabric_leather_01', leatherAltRes);

  const plaster = createPlasterTextures(anisotropy);
  const walnutMantel = createWalnutMantelTextures(anisotropy);
  const fireBrick = createFireBrickTextures(anisotropy);
  const sootOverlay = createSootOverlayTexture(anisotropy);
  const charcoalEmber = createCharcoalEmberTextures(anisotropy);
  const bark = createBarkTextures(anisotropy);
  const cableKnit = createCableKnitTextures(anisotropy);
  const rug = createRugTextures(anisotropy);
  const lampShade = createLampShadeTexture(anisotropy);
  const { map: painting, bump: paintingBump } = createPaintingTextures(anisotropy);
  const openPageLeft = createOpenBookPageTexture(anisotropy, false);
  const openPageRight = createOpenBookPageTexture(anisotropy, true);
  const paperEdge = createPaperEdgeTexture(anisotropy);
  const bookBindings = BOOK_COVER_PALETTE.map((_, i) => createBookBindingTextures(anisotropy, i));
  const bookLeatherBump = createLeatherBumpTexture(anisotropy);
  const brassBump = createLeatherBumpTexture(anisotropy);
  const contactShadow = createRadialTexture([
    [0, 'rgba(6, 4, 3, 0.78)'],
    [0.48, 'rgba(6, 4, 3, 0.36)'],
    [1, 'rgba(6, 4, 3, 0)'],
  ]);
  const softGlow = createRadialTexture([
    [0, 'rgba(255, 224, 178, 0.85)'],
    [0.32, 'rgba(255, 178, 108, 0.32)'],
    [0.68, 'rgba(240, 128, 56, 0.08)'],
    [1, 'rgba(220, 96, 36, 0)'],
  ]);
  const dustSprite = createRadialTexture([
    [0, 'rgba(255, 238, 206, 0.92)'],
    [0.45, 'rgba(255, 212, 152, 0.35)'],
    [1, 'rgba(255, 194, 126, 0)'],
  ]);

  const allLocal: THREE.Texture[] = [
    plaster.map!, plaster.bumpMap!, plaster.roughnessMap!,
    walnutMantel.map!, walnutMantel.bumpMap!, walnutMantel.roughnessMap!,
    fireBrick.map!, fireBrick.bumpMap!, sootOverlay,
    charcoalEmber.map, charcoalEmber.emissiveMap, charcoalEmber.bumpMap,
    bark.map, bark.bumpMap,
    cableKnit.map, cableKnit.bumpMap,
    rug.map!, rug.bumpMap!,
    lampShade, painting, paintingBump,
    openPageLeft, openPageRight, paperEdge,
    bookLeatherBump, brassBump,
    contactShadow, softGlow, dustSprite,
    ...bookBindings.flatMap((b) => [
      b.spineMap, b.spineMetalnessMap, b.spineRoughnessMap,
      b.coverMap, b.coverMetalnessMap, b.coverRoughnessMap,
    ]),
  ];

  return {
    walnut: walnutRes.set,
    walnutVertical: walnutVertRes.set,
    walnutFine: walnutFineRes.set,
    walnutMantel,
    floor: floorRes.set,
    plaster,
    stone: stoneRes.set,
    hearthStone: hearthRes.set,
    fireBrick,
    sootOverlay,
    charcoalEmber,
    bark,
    cableKnit,
    rug,
    woolPile: woolRes.set,
    velvet: velvetRes.set,
    knit: knitRes.set,
    linen: linenRes.set,
    leather: leatherRes.set,
    leatherAlt: leatherAltRes.set,
    lampShade,
    painting,
    paintingBump,
    openPageLeft,
    openPageRight,
    paperEdge,
    bookBindings,
    bookLeatherBump,
    brassBump,
    contactShadow,
    softGlow,
    dustSprite,
    loadedPolyHavenIds,
    dispose: () => {
      rawList.forEach((t) => t.dispose());
      allLocal.forEach((t) => t.dispose());
    },
  };
}
