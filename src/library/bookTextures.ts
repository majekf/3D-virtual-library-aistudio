import * as THREE from 'three';
import type { BookRecord } from './bookModel';
import { buildBookPages } from './bookPages';
import { createRng } from './bookLayout';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(tex: THREE.CanvasTexture, srgb: boolean, aniso = 8): THREE.CanvasTexture {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 12,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawLeatherGrain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, alpha = 0.08): void {
  const rng = createRng(seed);
  for (let i = 0; i < 650; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark ? `rgba(10,6,4,${alpha * rng()})` : `rgba(255,236,204,${alpha * 0.55 * rng()})`;
    ctx.fillRect(x, y, 2 + rng() * 5, 1 + rng() * 3);
  }
}

export interface TableLeatherBookSpec {
  baseColor: string;
  edgeShade: string;
  goldColor: string;
  title: string;
  author: string;
  seed: number;
}

export const SIDE_TABLE_LEATHER_BOOKS: readonly TableLeatherBookSpec[] = [
  {
    baseColor: '#254a8a',
    edgeShade: '#13274c',
    goldColor: '#e2bd6c',
    title: 'Hviezdy nad Tatrami',
    author: 'J. Kráľ',
    seed: 911,
  },
  {
    baseColor: '#a85a22',
    edgeShade: '#5d2d0f',
    goldColor: '#edd086',
    title: 'Cestopis',
    author: 'M. Kukučín',
    seed: 922,
  },
  {
    baseColor: '#8f2432',
    edgeShade: '#4c1019',
    goldColor: '#e8c775',
    title: 'Sonety',
    author: 'P. O. Hviezdoslav',
    seed: 933,
  },
];

export function createTableBookMaterials(
  spec: TableLeatherBookSpec,
  bumpMap: THREE.Texture | null,
  aniso = 4,
): { spineMat: THREE.MeshStandardMaterial; coverMat: THREE.MeshStandardMaterial; dispose: () => void } {
  const [sc, sCtx] = makeCanvas(192, 512);
  const [sm, smCtx] = makeCanvas(192, 512);

  sCtx.fillStyle = spec.baseColor;
  sCtx.fillRect(0, 0, 192, 512);
  smCtx.fillStyle = '#080808';
  smCtx.fillRect(0, 0, 192, 512);

  const grad = sCtx.createLinearGradient(0, 0, 192, 0);
  grad.addColorStop(0, spec.edgeShade);
  grad.addColorStop(0.22, 'rgba(255,244,224,0.08)');
  grad.addColorStop(0.5, 'rgba(255,248,232,0.16)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.08)');
  grad.addColorStop(1, spec.edgeShade);
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 192, 512);
  drawLeatherGrain(sCtx, 192, 512, spec.seed, 0.085);

  const bands = [54, 152, 256, 360, 458];
  for (const by of bands) {
    sCtx.fillStyle = 'rgba(0,0,0,0.34)';
    sCtx.fillRect(0, by + 5, 192, 7);
    sCtx.fillStyle = 'rgba(255,240,210,0.18)';
    sCtx.fillRect(0, by - 5, 192, 4);
    sCtx.fillStyle = spec.goldColor;
    sCtx.fillRect(14, by - 10, 164, 3);
    sCtx.fillRect(14, by + 11, 164, 3);
    smCtx.fillStyle = '#e0e0e0';
    smCtx.fillRect(14, by - 10, 164, 3);
    smCtx.fillRect(14, by + 11, 164, 3);
  }

  sCtx.save();
  sCtx.translate(96, 256);
  sCtx.rotate(-Math.PI / 2);
  sCtx.strokeStyle = spec.goldColor;
  sCtx.lineWidth = 2.5;
  sCtx.strokeRect(-72, -38, 144, 76);
  sCtx.fillStyle = spec.goldColor;
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.font = 'bold 20px Georgia, serif';
  sCtx.fillText(spec.title, 0, -10, 132);
  sCtx.font = 'italic 14px Georgia, serif';
  sCtx.fillText(spec.author, 0, 16, 132);
  sCtx.restore();

  smCtx.strokeStyle = '#dcdcdc';
  smCtx.lineWidth = 2.5;
  smCtx.strokeRect(58, 184, 76, 144);

  const [cc, cCtx] = makeCanvas(512, 640);
  const [cm, cmCtx] = makeCanvas(512, 640);

  cCtx.fillStyle = spec.baseColor;
  cCtx.fillRect(0, 0, 512, 640);
  cmCtx.fillStyle = '#080808';
  cmCtx.fillRect(0, 0, 512, 640);

  const cVig = cCtx.createRadialGradient(256, 300, 60, 256, 320, 410);
  cVig.addColorStop(0, 'rgba(255,244,220,0.16)');
  cVig.addColorStop(1, 'rgba(10,6,4,0.42)');
  cCtx.fillStyle = cVig;
  cCtx.fillRect(0, 0, 512, 640);
  drawLeatherGrain(cCtx, 512, 640, spec.seed + 7, 0.08);

  const paintGoldFrame = (ctx: CanvasRenderingContext2D, color: string) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 5;
    ctx.strokeRect(34, 38, 444, 564);
    ctx.lineWidth = 2.2;
    ctx.strokeRect(50, 54, 412, 532);

    const corners: Array<[number, number, number, number]> = [
      [50, 54, 1, 1],
      [462, 54, -1, 1],
      [50, 586, 1, -1],
      [462, 586, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sx * 42, cy);
      ctx.lineTo(cx, cy + sy * 42);
      ctx.closePath();
      ctx.fill();
    }

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 315, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(256, 315, 62, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 18, 315 + Math.sin(a) * 18);
      ctx.lineTo(256 + Math.cos(a) * 58, 315 + Math.sin(a) * 58);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(256, 315, 11, 0, Math.PI * 2);
    ctx.fill();
  };

  paintGoldFrame(cCtx, spec.goldColor);
  paintGoldFrame(cmCtx, '#e2e2e2');

  cCtx.fillStyle = spec.goldColor;
  cCtx.textAlign = 'center';
  cCtx.font = 'bold 30px Georgia, serif';
  cCtx.fillText(spec.title, 256, 175, 360);
  cCtx.font = 'italic 21px Georgia, serif';
  cCtx.fillText(spec.author, 256, 472, 340);

  const spineMap = configureTex(new THREE.CanvasTexture(sc), true, aniso);
  const spineMetal = configureTex(new THREE.CanvasTexture(sm), false, aniso);
  const coverMap = configureTex(new THREE.CanvasTexture(cc), true, aniso);
  const coverMetal = configureTex(new THREE.CanvasTexture(cm), false, aniso);

  const spineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: spineMap,
    metalnessMap: spineMetal,
    metalness: 0.65,
    roughness: 0.62,
    ...(bumpMap ? { bumpMap, bumpScale: 0.004 } : {}),
  });

  const coverMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: coverMap,
    metalnessMap: coverMetal,
    metalness: 0.58,
    roughness: 0.66,
    ...(bumpMap ? { bumpMap, bumpScale: 0.004 } : {}),
  });

  return {
    spineMat,
    coverMat,
    dispose: () => {
      spineMap.dispose();
      spineMetal.dispose();
      coverMap.dispose();
      coverMetal.dispose();
      spineMat.dispose();
      coverMat.dispose();
    },
  };
}

export interface SpineLabelAtlas {
  texture: THREE.CanvasTexture;
  uvRects: Map<string, { u0: number; v0: number; u1: number; v1: number }>;
  dispose: () => void;
}

/**
 * Generates ONE shared atlas containing vertical spine labels for featured & custom books.
 * Automatically adapts cell resolution so 500+ books stay cleanly within 2048px–4096px GPU limits.
 */
export function buildSpineLabelAtlas(books: readonly BookRecord[], aniso = 4): SpineLabelAtlas {
  const cappedCount = Math.min(books.length, 320);
  const cols = cappedCount > 96 ? 16 : 12;
  const rows = Math.max(1, Math.ceil(cappedCount / cols));
  const cellW = cappedCount > 96 ? 96 : 128;
  const cellH = cappedCount > 192 ? 256 : 512;
  const w = cols * cellW;
  const h = rows * cellH;
  const [c, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const uvRects = new Map<string, { u0: number; v0: number; u1: number; v1: number }>();

  const titleSize = Math.round((cellH / 512) * 26);
  const authorSize = Math.round((cellH / 512) * 18);
  const padX = Math.round((cellW / 128) * 14);
  const padY = Math.round((cellH / 512) * 54);

  for (let idx = 0; idx < cappedCount; idx++) {
    const book = books[idx];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x0 = col * cellW;
    const y0 = row * cellH;

    ctx.fillStyle = 'rgba(12, 8, 5, 0.68)';
    ctx.fillRect(x0 + padX, y0 + padY, cellW - padX * 2, cellH - padY * 2);
    ctx.strokeStyle = book.binding.accentColor;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = Math.max(1.5, (cellW / 128) * 2.5);
    ctx.strokeRect(x0 + padX + 2, y0 + padY + 2, cellW - padX * 2 - 4, cellH - padY * 2 - 4);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(x0 + cellW / 2, y0 + cellH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxTxtW = cellH - padY * 2 - 20;
    const off = Math.round((cellH / 512) * 14);

    ctx.fillStyle = 'rgba(0,0,0,0.78)';
    ctx.font = `bold ${titleSize}px Georgia, serif`;
    ctx.fillText(book.title, 1.5, -off, maxTxtW);
    ctx.font = `italic ${authorSize}px Georgia, serif`;
    ctx.fillText(book.author, 1.5, off + 3, maxTxtW);

    ctx.fillStyle = book.binding.textColor || '#f2dba2';
    ctx.font = `bold ${titleSize}px Georgia, serif`;
    ctx.fillText(book.title, 0, -off - 1, maxTxtW);
    ctx.font = `italic ${authorSize}px Georgia, serif`;
    ctx.fillText(book.author, 0, off + 2, maxTxtW);
    ctx.restore();

    const u0 = x0 / w;
    const u1 = (x0 + cellW) / w;
    const v1 = 1 - y0 / h;
    const v0 = 1 - (y0 + cellH) / h;
    uvRects.set(book.id, { u0, v0, u1, v1 });
  }

  const texture = configureTex(new THREE.CanvasTexture(c), true, aniso);
  return {
    texture,
    uvRects,
    dispose: () => texture.dispose(),
  };
}

export function createDetailedSpineTexture(book: BookRecord, aniso = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 1024);
  ctx.fillStyle = book.binding.color;
  ctx.fillRect(0, 0, 256, 1024);

  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(0.2, 'rgba(255,244,224,0.06)');
  grad.addColorStop(0.5, 'rgba(255,244,224,0.12)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1024);
  drawLeatherGrain(ctx, 256, 1024, (book.year ?? 1890) * 13 + book.title.length, 0.08);

  for (const by of [110, 270, 760, 910]) {
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(0, by + 6, 256, 10);
    ctx.fillStyle = book.binding.accentColor;
    ctx.fillRect(18, by - 12, 220, 4);
    ctx.fillRect(18, by + 18, 220, 4);
  }

  const authorText = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();

  ctx.save();
  ctx.translate(128, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = book.binding.accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(-210, -76, 420, 152);

  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(book.title, 2, authorText ? -20 : 2, 390);
  if (authorText) {
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText(authorText, 2, 28, 390);
  }

  ctx.fillStyle = book.binding.textColor;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(book.title, 0, authorText ? -22 : 0, 390);
  if (authorText) {
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText(authorText, 0, 26, 390);
  }
  ctx.restore();

  return configureTex(new THREE.CanvasTexture(c), true, aniso);
}

/**
 * Renders 6 distinct classical bookbinding ornament motifs (plus optional custom image cover).
 */
export function createDetailedCoverTexture(
  book: BookRecord,
  isBack = false,
  aniso = 8,
  customCoverImage?: HTMLImageElement | null,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 768);
  ctx.fillStyle = book.binding.color;
  ctx.fillRect(0, 0, 512, 768);

  if (!isBack && customCoverImage) {
    ctx.drawImage(customCoverImage, 0, 0, 512, 768);
    // Subtle aged leather edge vignette so uploaded image sits naturally on the hardcover
    const edgeVig = ctx.createRadialGradient(256, 384, 180, 256, 384, 460);
    edgeVig.addColorStop(0, 'rgba(0,0,0,0)');
    edgeVig.addColorStop(1, 'rgba(12,8,5,0.34)');
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, 512, 768);
    ctx.strokeStyle = book.binding.accentColor;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 476, 732);
    ctx.globalAlpha = 1;
    return configureTex(new THREE.CanvasTexture(c), true, aniso);
  }

  const vig = ctx.createRadialGradient(256, 360, 70, 256, 384, 480);
  vig.addColorStop(0, 'rgba(255,244,220,0.12)');
  vig.addColorStop(1, 'rgba(0,0,0,0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 512, 768);
  drawLeatherGrain(ctx, 512, 768, (book.year ?? 1890) * 7 + (isBack ? 31 : 5), 0.08);

  const ornament = book.binding.ornament;
  ctx.strokeStyle = book.binding.accentColor;
  ctx.fillStyle = book.binding.accentColor;

  // Outer gilt rules shared cleanly
  ctx.lineWidth = 4;
  ctx.strokeRect(30, 34, 452, 700);
  ctx.lineWidth = 1.8;
  ctx.strokeRect(46, 50, 420, 668);

  if (isBack) {
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(256, 384, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'italic 18px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tichá čitáreň', 256, 668);
    ctx.globalAlpha = 1;
    return configureTex(new THREE.CanvasTexture(c), true, aniso);
  }

  // Distinct ornamental framing per motif (6 rich classical styles!)
  let titleY = 176;
  let authorY = 574;

  switch (ornament) {
    case 'fillets': {
      ctx.lineWidth = 2.4;
      ctx.strokeRect(66, 70, 380, 628);
      for (const [cx, cy] of [[66, 70], [446, 70], [66, 698], [446, 698]]) {
        ctx.fillRect(cx - 5, cy - 5, 10, 10);
      }
      ctx.lineWidth = 1.6;
      ctx.strokeRect(108, 360, 296, 128);
      titleY = 196;
      authorY = 434;
      break;
    }
    case 'medallion': {
      // Ornate central diamond cartouche + brass corner dots
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(256, 325);
      ctx.lineTo(346, 420);
      ctx.lineTo(256, 515);
      ctx.lineTo(166, 420);
      ctx.closePath();
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(256, 345);
      ctx.lineTo(324, 420);
      ctx.lineTo(256, 495);
      ctx.lineTo(188, 420);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(256, 420, 12, 0, Math.PI * 2);
      ctx.fill();
      titleY = 174;
      authorY = 590;
      break;
    }
    case 'bands': {
      // Architectural blind-tooled horizontal bands dividing the cover
      for (const y of [290, 312, 480, 502]) {
        ctx.fillRect(46, y, 420, y === 290 || y === 502 ? 4 : 2);
      }
      ctx.lineWidth = 2.5;
      ctx.strokeRect(86, 336, 340, 122);
      titleY = 166;
      authorY = 408;
      break;
    }
    case 'corner': {
      // Quadrant gilt corner triangles + central oval escutcheon
      const corners: Array<[number, number, number, number]> = [
        [46, 50, 1, 1],
        [466, 50, -1, 1],
        [46, 718, 1, -1],
        [466, 718, -1, -1],
      ];
      for (const [cx, cy, sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + sx * 64, cy);
        ctx.lineTo(cx, cy + sy * 64);
        ctx.closePath();
        ctx.fill();
      }
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(256, 422, 54, 76, 0, 0, Math.PI * 2);
      ctx.stroke();
      titleY = 182;
      authorY = 584;
      break;
    }
    case 'rosette': {
      // Classical 8-petal floral gilt rosette inside dotted ring
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(256, 426, 74, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        ctx.beginPath();
        ctx.arc(256 + Math.cos(a) * 62, 426 + Math.sin(a) * 62, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.save();
        ctx.translate(256, 426);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(0, -26, 10, 22, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      titleY = 176;
      authorY = 574;
      break;
    }
    case 'arch': {
      // Pointed gothic/renaissance cathedral arch frame
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(88, 668);
      ctx.lineTo(88, 250);
      ctx.quadraticCurveTo(88, 118, 256, 86);
      ctx.quadraticCurveTo(424, 118, 424, 250);
      ctx.lineTo(424, 668);
      ctx.closePath();
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(106, 650);
      ctx.lineTo(106, 256);
      ctx.quadraticCurveTo(106, 136, 256, 108);
      ctx.quadraticCurveTo(406, 136, 406, 256);
      ctx.lineTo(406, 650);
      ctx.closePath();
      ctx.stroke();
      titleY = 236;
      authorY = 556;
      break;
    }
    default: {
      ctx.lineWidth = 1.6;
      ctx.strokeRect(72, 76, 368, 616);
      break;
    }
  }

  const authorText = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();
  const yearLabel = book.writtenDate?.raw?.trim() || (typeof book.year === 'number' ? String(book.year) : '');

  // Embossed cover typography
  ctx.textAlign = 'center';
  ctx.fillStyle = book.binding.textColor;
  ctx.font = 'bold 40px Georgia, serif';
  const titleLines = wrapText(ctx, book.title, 340, 3);
  titleLines.forEach((line, i) => {
    ctx.fillText(line, 256, titleY + i * 46);
  });

  if (authorText || yearLabel) {
    ctx.fillStyle = book.binding.accentColor;
    ctx.fillRect(166, titleY + titleLines.length * 46 - 14, 180, 2);
  }

  if (authorText) {
    ctx.fillStyle = book.binding.textColor;
    ctx.font = 'italic 26px Georgia, serif';
    ctx.fillText(authorText, 256, authorY, 340);
  }

  if (yearLabel) {
    ctx.font = '20px Georgia, serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(yearLabel, 256, 646, 320);
    ctx.globalAlpha = 1;
  }

  return configureTex(new THREE.CanvasTexture(c), true, aniso);
}

/**
 * Generates an ornate dark-academia book cover image offline as a Blob when no external AI image model is configured.
 */
export async function generateProceduralCoverBlob(params: {
  title: string;
  author?: string;
  baseColor?: string;
  accentColor?: string;
  genre?: string;
}): Promise<Blob> {
  const [c, ctx] = makeCanvas(512, 768);
  const base = params.baseColor || '#4a1f1c';
  const accent = params.accentColor || '#d4b06a';

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 768);

  const vig = ctx.createRadialGradient(256, 330, 50, 256, 384, 490);
  vig.addColorStop(0, 'rgba(255, 240, 210, 0.16)');
  vig.addColorStop(0.65, 'rgba(18, 10, 6, 0.14)');
  vig.addColorStop(1, 'rgba(8, 4, 2, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 512, 768);
  drawLeatherGrain(ctx, 512, 768, params.title.length * 41 + 19, 0.1);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 32, 456, 704);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(44, 48, 424, 672);

  // Classical celestial rosette emblem
  ctx.save();
  ctx.translate(256, 442);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
    ctx.lineTo(Math.cos(a) * 82, Math.sin(a) * 82);
    ctx.stroke();
  }
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  if (params.genre?.trim()) {
    ctx.font = 'italic 20px Georgia, serif';
    ctx.globalAlpha = 0.85;
    ctx.fillText(params.genre.trim().toUpperCase(), 256, 108, 360);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = '#f2dfb3';
  ctx.font = 'bold 42px Georgia, serif';
  const lines = wrapText(ctx, params.title.trim(), 360, 4);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 256, 186 + idx * 50);
  });

  if (params.author?.trim()) {
    ctx.fillStyle = accent;
    ctx.fillRect(170, 580, 172, 2);
    ctx.fillStyle = '#edd7a6';
    ctx.font = 'italic 27px Georgia, serif';
    ctx.fillText(params.author.trim(), 256, 628, 360);
  }

  return new Promise((resolve, reject) => {
    c.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Nepodarilo sa vytvoriť obrázok obálky.'));
    }, 'image/webp', 0.92);
  });
}

/**
 * Traditional muted brown-burgundy veined marbled endpaper (`predsádkový papier`) for Page 1 facing leaf.
 */
export function createMarbledEndpaperTexture(
  book: BookRecord,
  aniso = 8,
): THREE.CanvasTexture {
  const w = 1536;
  const h = 2048;
  const [c, ctx] = makeCanvas(w, h);

  // Subtle warm muted walnut-parchment ground
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#5a3629');
  bgGrad.addColorStop(0.5, '#47251e');
  bgGrad.addColorStop(1, '#391c18');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const rng = createRng((book.year ?? 1890) * 19 + book.title.length * 37);

  // Soft cloudy stone pools in muted burgundy, umber, and warm sepia (zero bright rainbow stripes)
  const poolColors = [
    'rgba(96, 33, 29, 0.34)',   // muted deep burgundy
    'rgba(46, 26, 19, 0.38)',   // dark walnut brown
    'rgba(116, 74, 48, 0.25)',  // warm antique chestnut
    'rgba(164, 134, 98, 0.16)', // soft parchment veil
  ];
  for (let i = 0; i < 110; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rx = 80 + rng() * 210;
    const ry = 55 + rng() * 145;
    const rad = ctx.createRadialGradient(px, py, 8, px, py, rx);
    const col = poolColors[i % poolColors.length];
    rad.addColorStop(0, col);
    rad.addColorStop(1, 'rgba(42, 22, 17, 0)');
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rng() * Math.PI);
    ctx.scale(1, ry / rx);
    ctx.translate(-px, -py);
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(px, py, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Delicate organic agate/marble veins (subtle hairline combing, never thick cartoon ribbons)
  const veinColors = [
    'rgba(214, 190, 152, 0.24)',
    'rgba(148, 108, 74, 0.28)',
    'rgba(34, 16, 14, 0.36)',
    'rgba(128, 52, 44, 0.26)',
  ];
  for (let v = 0; v < 52; v++) {
    let vx = (rng() * 1.15 - 0.08) * w;
    let vy = rng() * h;
    ctx.strokeStyle = veinColors[v % veinColors.length];
    ctx.lineWidth = 1.6 + rng() * 3.8;
    ctx.beginPath();
    ctx.moveTo(vx, vy);
    const steps = 22;
    const baseAngle = -0.35 + rng() * 0.7;
    for (let s = 0; s < steps; s++) {
      const ang = baseAngle + Math.sin(s * 0.55 + v) * 0.42 + (rng() - 0.5) * 0.25;
      vx += Math.cos(ang) * (w / 14);
      vy += Math.sin(ang) * (h / 18);
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }

  // Fine mineral paper speckles
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rng() > 0.55 ? 'rgba(222, 200, 164, 0.18)' : 'rgba(24, 12, 10, 0.24)';
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 1.2 + rng() * 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle right-hand spine hinge crease shadow
  const gutter = ctx.createLinearGradient(w, 0, w - 180, 0);
  gutter.addColorStop(0, 'rgba(18, 9, 6, 0.62)');
  gutter.addColorStop(0.5, 'rgba(34, 18, 12, 0.18)');
  gutter.addColorStop(1, 'rgba(34, 18, 12, 0)');
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, w, h);

  // Restrained antique gilt border
  ctx.strokeStyle = 'rgba(186, 148, 86, 0.34)';
  ctx.lineWidth = 3;
  ctx.strokeRect(72, 72, w - 144, h - 144);

  return configureTex(new THREE.CanvasTexture(c), true, aniso);
}

/**
 * Generates razor-sharp 1536×2048 bright warm-cream paper (`#fcf5e3`) with large readable ink (`>=1.5x`).
 * Driven directly by the shared `buildBookPages(book)` pagination model (omits all empty fields!).
 */
export function createBookPageTexture(
  book: BookRecord,
  side: 'left' | 'right',
  spreadIndex: number,
  aniso = 8,
  customCoverImage?: HTMLImageElement | null,
): THREE.CanvasTexture {
  if (spreadIndex === 0 && side === 'left') {
    return createMarbledEndpaperTexture(book, aniso);
  }

  const w = 1536;
  const h = 2048;
  const [c, ctx] = makeCanvas(w, h);

  // Warm bright cream laid-paper base
  ctx.fillStyle = '#fcf5e3';
  ctx.fillRect(0, 0, w, h);

  const rng = createRng((book.year ?? 1890) + (side === 'right' ? 99 : 13) + spreadIndex * 7);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = `rgba(128, 96, 58, ${rng() * 0.022})`;
    ctx.fillRect(rng() * w, rng() * h, 10 + rng() * 26, 2.5);
  }

  // Gentle edge warmth (keeps full reading area luminous & crisp)
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.42, w / 2, h / 2, w * 0.86);
  vig.addColorStop(0, 'rgba(120, 88, 48, 0)');
  vig.addColorStop(1, 'rgba(104, 72, 36, 0.11)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Inner spine crease shadow
  const gutter = side === 'right'
    ? ctx.createLinearGradient(0, 0, 145, 0)
    : ctx.createLinearGradient(w, 0, w - 145, 0);
  gutter.addColorStop(0, 'rgba(34, 20, 10, 0.34)');
  gutter.addColorStop(0.45, 'rgba(64, 42, 22, 0.09)');
  gutter.addColorStop(1, 'rgba(64, 42, 22, 0)');
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, w, h);

  // High-contrast deep walnut-black ink
  const inkDark = '#150c06';
  const inkMuted = '#442d1a';
  const inkAccent = '#6b2216';

  ctx.strokeStyle = 'rgba(102, 70, 38, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(92, 92, w - 184, h - 184);

  const built = buildBookPages(book);
  const maxTextW = w - 256;
  const leftMargin = 128;

  if (side === 'left') {
    // Quiet facing leaf on spread >= 1: running header + ornamental bookplate flourish
    ctx.textAlign = 'center';
    ctx.fillStyle = inkMuted;
    ctx.font = 'italic 54px Georgia, serif';
    ctx.fillText(book.title, w / 2, 240, maxTextW);

    ctx.fillStyle = inkAccent;
    ctx.fillRect(w / 2 - 140, 286, 280, 4);

    if (customCoverImage) {
      const thumbW = 420;
      const thumbH = 620;
      const tx = w / 2 - thumbW / 2;
      const ty = 420;
      ctx.drawImage(customCoverImage, tx, ty, thumbW, thumbH);
      ctx.strokeStyle = 'rgba(92, 62, 34, 0.55)';
      ctx.lineWidth = 5;
      ctx.strokeRect(tx, ty, thumbW, thumbH);
    } else {
      ctx.strokeStyle = 'rgba(107, 34, 22, 0.35)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 40, 175, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 40, 145, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = inkAccent;
      ctx.font = 'italic 56px Georgia, serif';
      ctx.fillText('Tichá čitáreň', w / 2, h / 2 - 26);
    }

    const authorStr = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();
    if (authorStr) {
      ctx.fillStyle = inkMuted;
      ctx.font = 'italic 50px Georgia, serif';
      ctx.fillText(authorStr, w / 2, h - 310, maxTextW);
    }

    ctx.fillStyle = inkMuted;
    ctx.font = 'italic 46px Georgia, serif';
    ctx.fillText('•', w / 2, h - 134);
    return configureTex(new THREE.CanvasTexture(c), true, aniso);
  }

  // Right page: render the exact shared spread content at >=1.5x enlarged, ultra-clear serif sizing
  const spread = built.spreads[Math.min(spreadIndex, built.spreads.length - 1)];
  let y = 214;
  const bottomLimit = h - 220;

  for (const line of spread.lines) {
    if (y > bottomLimit) break;

    switch (line.kind) {
      case 'kicker': {
        ctx.textAlign = 'center';
        ctx.fillStyle = inkMuted;
        ctx.font = 'italic 44px Georgia, serif';
        ctx.fillText(line.text ?? '', w / 2, y, maxTextW);
        y += 114;
        break;
      }
      case 'heading': {
        ctx.textAlign = spread.kind === 'title' || spread.kind === 'exlibris' ? 'center' : 'left';
        ctx.fillStyle = inkDark;
        const isMainTitle = spread.kind === 'title';
        const titleText = line.text ?? '';
        const titleLen = titleText.length;
        const fontSize = isMainTitle ? (titleLen > 40 ? 72 : titleLen > 24 ? 84 : 96) : 78;
        const lineHeight = fontSize + 18;
        ctx.font = `bold ${fontSize}px Georgia, serif`;
        const wrapped = wrapText(ctx, titleText, maxTextW, isMainTitle ? 4 : 2);
        for (const wl of wrapped) {
          ctx.fillText(wl, ctx.textAlign === 'center' ? w / 2 : leftMargin, y);
          y += lineHeight;
        }
        y += 14;
        break;
      }
      case 'subheading': {
        ctx.textAlign = spread.kind === 'title' ? 'center' : 'left';
        ctx.fillStyle = spread.kind === 'title' ? inkMuted : inkAccent;
        ctx.font = spread.kind === 'title' ? 'italic 68px Georgia, serif' : 'bold 68px Georgia, serif';
        const wrapped = wrapText(ctx, line.text ?? '', maxTextW, 2);
        for (const wl of wrapped) {
          ctx.fillText(wl, ctx.textAlign === 'center' ? w / 2 : leftMargin, y);
          y += 82;
        }
        y += 8;
        break;
      }
      case 'rule': {
        ctx.fillStyle = 'rgba(107, 34, 22, 0.58)';
        if (spread.kind === 'title' || spread.kind === 'exlibris') {
          ctx.fillRect(w / 2 - 150, y - 6, 300, 4);
        } else {
          ctx.fillRect(leftMargin, y - 6, 280, 4);
        }
        y += 56;
        break;
      }
      case 'badge': {
        ctx.textAlign = 'left';
        ctx.fillStyle = inkAccent;
        ctx.font = 'bold 48px Georgia, serif';
        ctx.fillText((line.text ?? '').toUpperCase(), leftMargin, y, maxTextW);
        y += 66;
        break;
      }
      case 'quote': {
        ctx.textAlign = 'left';
        ctx.fillStyle = inkDark;
        ctx.font = 'italic 70px Georgia, serif';
        const wrapped = wrapText(ctx, `„${line.text ?? ''}“`, maxTextW - 36, 6);
        const startY = y;
        for (const wl of wrapped) {
          if (y > bottomLimit) break;
          ctx.fillText(wl, leftMargin + 30, y);
          y += 92;
        }
        ctx.fillStyle = 'rgba(107, 34, 22, 0.45)';
        ctx.fillRect(leftMargin, startY - 46, 8, Math.max(48, y - startY + 24));
        y += 14;
        break;
      }
      case 'body': {
        ctx.textAlign = 'left';
        ctx.fillStyle = inkDark;
        ctx.font = '70px Georgia, serif';
        const wrapped = wrapText(ctx, line.text ?? '', maxTextW, 9);
        for (const wl of wrapped) {
          if (y > bottomLimit) break;
          ctx.fillText(wl, leftMargin, y);
          y += 92;
        }
        y += 18;
        break;
      }
      case 'kv': {
        ctx.textAlign = 'left';
        ctx.fillStyle = inkMuted;
        ctx.font = 'italic 50px Georgia, serif';
        ctx.fillText(line.label ?? '', leftMargin, y, maxTextW);
        y += 66;

        ctx.fillStyle = inkDark;
        ctx.font = 'bold 68px Georgia, serif';
        const valLines = wrapText(ctx, line.value ?? '', maxTextW, 2);
        for (const vl of valLines) {
          if (y > bottomLimit) break;
          ctx.fillText(vl, leftMargin, y);
          y += 82;
        }

        ctx.strokeStyle = 'rgba(102, 70, 38, 0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(leftMargin, y - 34);
        ctx.lineTo(w - leftMargin, y - 34);
        ctx.stroke();
        y += 32;
        break;
      }
      case 'spacer': {
        y += 28;
        break;
      }
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = inkMuted;
  ctx.font = 'italic 46px Georgia, serif';
  ctx.fillText(`Strana ${spreadIndex + 1} / ${built.spreads.length}`, w / 2, h - 134);

  return configureTex(new THREE.CanvasTexture(c), true, aniso);
}

