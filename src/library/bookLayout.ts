export type BookPlacementKind = 'standing' | 'leaning' | 'stacked' | 'display';

export interface BookPlacement {
  id: number;
  bayIndex: number;
  shelfIndex: number;
  kind: BookPlacementKind;
  /** Local X center within bay [-bayInnerWidth/2, +bayInnerWidth/2] */
  x: number;
  /** Local Y bottom of book */
  y: number;
  /** Local Z center relative to shelf center (positive = toward room front) */
  z: number;
  width: number;  // thickness along X (or cover width for display)
  height: number; // height along Y
  depth: number;  // depth along Z (or thickness for display)
  tiltZ: number;
  yawY: number;
  colorIndex: number;
  ornamentVariant: number;
  hasRaisedBands: boolean;
  wornLevel: number;
}

export interface BookcaseDimensions {
  bayCount: number;
  bayInnerWidth: number;
  shelfDepth: number;
  shelfBottomYs: readonly number[];
  shelfClearHeight: number;
}

export interface ReservedSlot {
  bay: number;
  shelf: number;
  frac: number;
  width: number;
}

export const DEFAULT_BOOKCASE_DIMS: BookcaseDimensions = {
  bayCount: 2,
  bayInnerWidth: 0.72,
  shelfDepth: 0.30,
  shelfBottomYs: [0.68, 1.06, 1.44, 1.82, 2.20],
  shelfClearHeight: 0.345,
};

/**
 * Deterministic PRNG (Mulberry32) so every book stays faithfully in place across reloads.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Muted, historically grounded mixed binding palette: tobacco, forest green, navy blue,
 * black, cream parchment, saddle brown, olive, and restrained burgundy (never uniform red).
 */
export const BOOK_COVER_PALETTE: readonly {
  base: string;
  accent: string;
  spineText: string;
  isCloth: boolean;
  weight: number;
}[] = [
  { base: '#5a4328', accent: '#c9a664', spineText: '#e6cf98', isCloth: false, weight: 1.4 }, // tobacco leather
  { base: '#213125', accent: '#c3a05d', spineText: '#e0c78d', isCloth: false, weight: 1.4 }, // dark forest green
  { base: '#1e2836', accent: '#c2a264', spineText: '#e1cb96', isCloth: true, weight: 1.3 },  // midnight navy cloth
  { base: '#1f1d1c', accent: '#c09c5a', spineText: '#dfc487', isCloth: false, weight: 1.1 }, // aged black calfskin
  { base: '#b9a88a', accent: '#6d4e2a', spineText: '#382515', isCloth: true, weight: 1.1 },  // cream vellum parchment
  { base: '#463020', accent: '#bfa062', spineText: '#dec48a', isCloth: false, weight: 1.4 }, // saddle brown leather
  { base: '#4a1f1c', accent: '#c6a25c', spineText: '#e4c98c', isCloth: false, weight: 0.9 }, // muted burgundy morocco
  { base: '#4e4835', accent: '#c8ab6e', spineText: '#e6cf9d', isCloth: true, weight: 1.1 },  // aged olive linen
  { base: '#7d6c52', accent: '#3d2817', spineText: '#2c1a0d', isCloth: true, weight: 0.9 },  // oat buckram
  { base: '#34261c', accent: '#b89456', spineText: '#d9bc82', isCloth: false, weight: 1.2 }, // dark walnut brown
  { base: '#2b3230', accent: '#b8a06a', spineText: '#dac794', isCloth: true, weight: 1.0 },  // slate teal cloth
  { base: '#5f3b22', accent: '#d2ae66', spineText: '#ecd29b', isCloth: false, weight: 0.9 }, // warm chestnut
];

function pickWeightedColor(rng: () => number): number {
  const total = BOOK_COVER_PALETTE.reduce((s, p) => s + p.weight, 0);
  let r = rng() * total;
  for (let i = 0; i < BOOK_COVER_PALETTE.length; i++) {
    r -= BOOK_COVER_PALETTE[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

/**
 * Generates realistic, varied, non-overlapping shelf arrangements:
 * clustered groups, breathing gaps, varied heights/thicknesses/push-in depths,
 * leaning ends, flat stacks, reserved curio pockets, and rare front-facing display volumes.
 */
export function generateShelfBooks(
  seed: number,
  dims: BookcaseDimensions = DEFAULT_BOOKCASE_DIMS,
  displaySlots: ReadonlyArray<{ bay: number; shelf: number; frac: number }> = [],
  curioSlots: ReadonlyArray<ReservedSlot> = [],
): BookPlacement[] {
  const rng = createRng(seed);
  const placements: BookPlacement[] = [];
  let nextId = 1;

  for (let bay = 0; bay < dims.bayCount; bay++) {
    for (let shelf = 0; shelf < dims.shelfBottomYs.length; shelf++) {
      const shelfY = dims.shelfBottomYs[shelf];
      const halfW = dims.bayInnerWidth / 2 - 0.012;
      const shelfFrontZ = dims.shelfDepth / 2;

      const blocked: Array<{ min: number; max: number }> = [];

      // Reserve pockets for 3D shelf curios (vases, oil lamp, encyclopedia set)
      for (const curio of curioSlots) {
        if (curio.bay === bay && curio.shelf === shelf) {
          const rawC = -halfW + curio.width / 2 + curio.frac * Math.max(0, dims.bayInnerWidth - curio.width - 0.04);
          const cx = Math.max(-halfW + curio.width / 2, Math.min(halfW - curio.width / 2, rawC));
          blocked.push({ min: cx - curio.width / 2 - 0.014, max: cx + curio.width / 2 + 0.014 });
        }
      }

      const displaySpec = displaySlots.find((s) => s.bay === bay && s.shelf === shelf);
      if (displaySpec) {
        const coverW = 0.16 + rng() * 0.025;
        const coverH = 0.235 + rng() * 0.032;
        const coverThick = 0.030 + rng() * 0.014;
        const rawCenter = -halfW + coverW / 2 + 0.05 + displaySpec.frac * (dims.bayInnerWidth - coverW - 0.10);
        const centerX = Math.max(-halfW + coverW / 2 + 0.01, Math.min(halfW - coverW / 2 - 0.01, rawCenter));
        const overlapsCurio = blocked.some((b) => centerX + coverW / 2 + 0.012 > b.min && centerX - coverW / 2 - 0.012 < b.max);
        if (!overlapsCurio) {
          placements.push({
            id: nextId++,
            bayIndex: bay,
            shelfIndex: shelf,
            kind: 'display',
            x: centerX,
            y: shelfY,
            z: shelfFrontZ - 0.068,
            width: coverW,
            height: coverH,
            depth: coverThick,
            tiltZ: (rng() - 0.5) * 0.016,
            yawY: (rng() - 0.5) * 0.06,
            colorIndex: pickWeightedColor(rng),
            ornamentVariant: Math.floor(rng() * 5),
            hasRaisedBands: true,
            wornLevel: 0.25 + rng() * 0.5,
          });
          blocked.push({ min: centerX - coverW / 2 - 0.014, max: centerX + coverW / 2 + 0.014 });
        }
      }

      // Horizontal flat stack on one side when room allows
      if (blocked.length === 0 && rng() < 0.44) {
        const onRight = rng() > 0.48;
        const stackW = 0.165 + rng() * 0.035;
        const stackX = onRight ? halfW - stackW / 2 - 0.015 : -halfW + stackW / 2 + 0.015;
        const count = 2 + Math.floor(rng() * 3);
        let curY = shelfY;
        for (let k = 0; k < count; k++) {
          const thick = 0.022 + rng() * 0.018;
          const bW = stackW - k * 0.01 + (rng() - 0.5) * 0.012;
          const bD = 0.19 + rng() * 0.04;
          if (curY + thick > shelfY + dims.shelfClearHeight - 0.045) break;
          placements.push({
            id: nextId++,
            bayIndex: bay,
            shelfIndex: shelf,
            kind: 'stacked',
            x: stackX + (rng() - 0.5) * 0.014,
            y: curY,
            z: shelfFrontZ - bD / 2 - 0.028 - rng() * 0.03,
            width: bW,
            height: thick,
            depth: bD,
            tiltZ: 0,
            yawY: (rng() - 0.5) * 0.16,
            colorIndex: pickWeightedColor(rng),
            ornamentVariant: Math.floor(rng() * 5),
            hasRaisedBands: rng() > 0.45,
            wornLevel: 0.25 + rng() * 0.55,
          });
          curY += thick;
        }
        blocked.push({ min: stackX - stackW / 2 - 0.018, max: stackX + stackW / 2 + 0.018 });
      }

      blocked.sort((a, b) => a.min - b.min);
      const segments: Array<{ min: number; max: number }> = [];
      let cursor = -halfW;
      for (const b of blocked) {
        if (b.min - cursor > 0.045) segments.push({ min: cursor, max: b.min });
        cursor = Math.max(cursor, b.max);
      }
      if (halfW - cursor > 0.045) segments.push({ min: cursor, max: halfW });

      for (const seg of segments) {
        let x = seg.min;
        const leaveRightGap = rng() < 0.58 && seg.max - seg.min > 0.20;
        const maxX = leaveRightGap ? seg.max - (0.04 + rng() * 0.09) : seg.max;

        let lastColor = -1;
        while (x + 0.02 < maxX) {
          // Small deliberate breathing gap between clusters
          if (rng() < 0.12 && maxX - x > 0.18 && x > seg.min + 0.06) {
            x += 0.028 + rng() * 0.035;
          }
          const thick = 0.018 + rng() * 0.042;
          if (x + thick > maxX) break;

          const remaining = maxX - (x + thick);
          const isLastAndLeaning = leaveRightGap && remaining < 0.038 && rng() < 0.82;
          const tallRoll = rng();
          const height = Math.min(
            dims.shelfClearHeight - 0.020,
            tallRoll < 0.20
              ? 0.165 + rng() * 0.045 // pocket octavo
              : tallRoll > 0.82
                ? 0.285 + rng() * 0.045 // tall folio
                : 0.205 + rng() * 0.075, // standard
          );
          const depth = 0.175 + rng() * 0.075;
          // Varied push-in setback so spine front faces catch raking light unevenly
          const setback = 0.010 + rng() * 0.058;

          let colorIdx = pickWeightedColor(rng);
          // Occasional matching 2-volume set, otherwise diversify neighbors
          if (colorIdx === lastColor && rng() > 0.25) {
            colorIdx = (colorIdx + 1 + Math.floor(rng() * (BOOK_COVER_PALETTE.length - 1))) % BOOK_COVER_PALETTE.length;
          }
          lastColor = colorIdx;

          const centerX = x + thick / 2;
          const tiltZ = isLastAndLeaning ? -(0.16 + rng() * 0.11) : (rng() - 0.5) * 0.028;

          placements.push({
            id: nextId++,
            bayIndex: bay,
            shelfIndex: shelf,
            kind: isLastAndLeaning ? 'leaning' : 'standing',
            x: centerX,
            y: shelfY,
            z: shelfFrontZ - depth / 2 - setback,
            width: thick * 0.96,
            height,
            depth,
            tiltZ,
            yawY: (rng() - 0.5) * 0.04,
            colorIndex: colorIdx,
            ornamentVariant: Math.floor(rng() * 5),
            hasRaisedBands: rng() > 0.30,
            wornLevel: 0.18 + rng() * 0.65,
          });

          x += thick + 0.001 + rng() * 0.003;
        }
      }
    }
  }

  return placements;
}
