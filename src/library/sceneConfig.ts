export type BaseCameraPresetId = 'hero' | 'fireplace' | 'bookshelf' | 'table' | 'window';
export type CameraPresetId = BaseCameraPresetId | 'extra-1' | 'extra-2';
export type QualityTier = 'high' | 'eco';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  keyHint: string;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
  caption: string;
  /** Subtle depth-of-field aperture weight (0 = sharp everywhere, >0 only on close-ups) */
  dofAperture: number;
  dofFocus: number;
}

export interface RoomBounds {
  width: number;
  depth: number;
  height: number;
  halfWidth: number;
  halfDepth: number;
  wainscotHeight: number;
  floorY: number;
}

export const ROOM_BOUNDS: RoomBounds = {
  width: 6.8,
  depth: 7.4,
  height: 3.9,
  halfWidth: 3.4,
  halfDepth: 3.7,
  wainscotHeight: 0.96,
  floorY: 0,
};

export interface LightingPalette {
  fireCore: number;
  fireBounce: number;
  lampWarm: number;
  lampShade: number;
  candleAmber: number;
  windowDusk: number;
  roomShadow: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
}

/**
 * Calibrated physical color temperatures shifted cleanly toward golden amber & walnut
 * (zero pinkish-salmon tint), preserving true material albedo under AgX tone mapping.
 */
export const LIGHTING_PALETTE: LightingPalette = {
  fireCore: 0xffc062,    // ~2150 K golden-amber firelight (no red/pink cast)
  fireBounce: 0xf0ad4e,  // warm amber indirect bounce
  lampWarm: 0xffe2ad,    // ~2700 K warm golden incandescent bulb
  lampShade: 0xffeac4,   // linen shade glow
  candleAmber: 0xffcf7a, // ~2250 K beeswax taper
  windowDusk: 0x456cb5,  // crisp deep twilight blue
  roomShadow: 0x0c0a08,  // deeper rich espresso-charcoal shadow
  fogColor: 0x0e0b09,
  hemiSky: 0x355387,     // cool blue-slate upper fill
  hemiGround: 0x241d15,  // neutral warm-brown floor bounce
};

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'hero',
    label: 'Čitáreň',
    keyHint: '1',
    position: { x: 0.28, y: 1.15, z: 3.42 },
    target: { x: -0.14, y: 1.20, z: -2.18 },
    fov: 42,
    caption: 'Nadýchni sa. Chvíľu zostaň.',
    dofAperture: 0,
    dofFocus: 5.5,
  },
  {
    id: 'fireplace',
    label: 'Kozub',
    keyHint: '2',
    position: { x: -0.62, y: 1.08, z: 0.96 },
    target: { x: -2.98, y: 0.92, z: -1.35 },
    fov: 39,
    caption: 'Kameň teplý od ohňa a tichého praskania.',
    dofAperture: 0.00018,
    dofFocus: 3.1,
  },
  {
    id: 'bookshelf',
    label: 'Knižnica',
    keyHint: '3',
    position: { x: -0.82, y: 1.38, z: -0.58 },
    target: { x: -1.78, y: 1.66, z: -3.05 },
    fov: 38,
    caption: 'Orechová rezba a chrbty starých zväzkov.',
    dofAperture: 0.00022,
    dofFocus: 2.6,
  },
  {
    id: 'table',
    label: 'Stolík',
    keyHint: '4',
    position: { x: 0.56, y: 1.04, z: 0.94 },
    target: { x: -0.34, y: 0.56, z: -0.18 },
    fov: 38,
    caption: 'Niekto tu pred chvíľou čítal a hneď sa vráti.',
    dofAperture: 0.00034,
    dofFocus: 1.5,
  },
  {
    id: 'window',
    label: 'Okno',
    keyHint: '5',
    position: { x: 0.25, y: 1.18, z: 0.88 },
    target: { x: 3.28, y: 1.62, z: -1.18 },
    fov: 40,
    caption: 'Modrý súmrak a jesenný dážď na skle.',
    dofAperture: 0.00016,
    dofFocus: 3.6,
  },
];

export const EXTRA_CAMERA_PRESETS: Record<'extra-1' | 'extra-2', CameraPreset> = {
  'extra-1': {
    id: 'extra-1',
    label: 'Knižnica 3',
    keyHint: '6',
    position: { x: -0.52, y: 1.38, z: 1.55 },
    target: { x: -3.08, y: 1.58, z: 1.55 },
    fov: 40,
    caption: 'Pridaná orechová knižnica pri západnej stene.',
    dofAperture: 0.00018,
    dofFocus: 2.5,
  },
  'extra-2': {
    id: 'extra-2',
    label: 'Knižnica 4',
    keyHint: '7',
    position: { x: 0.52, y: 1.38, z: 1.75 },
    target: { x: 3.08, y: 1.58, z: 1.75 },
    fov: 40,
    caption: 'Pridaná orechová knižnica pri východnej stene.',
    dofAperture: 0.00018,
    dofFocus: 2.5,
  },
};

export interface QualityProfile {
  tier: QualityTier;
  dustCount: number;
  emberCount: number;
  fireFlameLayers: number;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  anisotropyCap: number;
  probeResolution: [number, number, number];
  probeCubemapSize: number;
  probeBounces: number;
  postEnabled: boolean;
  aoEnabled: boolean;
  dofEnabled: boolean;
}

export function getQualityProfile(tier: QualityTier, isSoftwareGl: boolean): QualityProfile {
  if (tier === 'eco' || isSoftwareGl) {
    return {
      tier: isSoftwareGl ? 'eco' : tier,
      dustCount: 80,
      emberCount: 36,
      fireFlameLayers: 6,
      pixelRatioCap: 1,
      shadowsEnabled: !isSoftwareGl,
      shadowMapSize: 1024,
      anisotropyCap: isSoftwareGl ? 2 : 4,
      // Fast compact grid only used as incremental fallback when /assets/baked/ is absent
      probeResolution: [6, 4, 6],
      probeCubemapSize: 16,
      probeBounces: 1,
      postEnabled: true,
      aoEnabled: true,
      dofEnabled: false,
    };
  }
  return {
    tier: 'high',
    dustCount: 190,
    emberCount: 68,
    fireFlameLayers: 8,
    pixelRatioCap: 2,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    anisotropyCap: 8,
    probeResolution: [7, 5, 7],
    probeCubemapSize: 24,
    probeBounces: 1,
    postEnabled: true,
    aoEnabled: true,
    dofEnabled: true,
  };
}

export function getCameraPreset(id: CameraPresetId): CameraPreset {
  if (id === 'extra-1' || id === 'extra-2') {
    return EXTRA_CAMERA_PRESETS[id];
  }
  return CAMERA_PRESETS.find((p) => p.id === id) ?? CAMERA_PRESETS[0];
}

export function getVisibleCameraPresets(extraBookcases: readonly ('extra-1' | 'extra-2')[] = []): CameraPreset[] {
  const list = [...CAMERA_PRESETS];
  if (extraBookcases.includes('extra-1')) list.push(EXTRA_CAMERA_PRESETS['extra-1']);
  if (extraBookcases.includes('extra-2')) list.push(EXTRA_CAMERA_PRESETS['extra-2']);
  return list;
}

export function isPointInsideRoom(point: Vec3Tuple, bounds: RoomBounds = ROOM_BOUNDS, margin = 0.22): boolean {
  return (
    point.x >= -bounds.halfWidth + margin &&
    point.x <= bounds.halfWidth - margin &&
    point.z >= -bounds.halfDepth + margin &&
    point.z <= bounds.halfDepth - margin &&
    point.y >= bounds.floorY + 0.28 &&
    point.y <= bounds.height - margin
  );
}

export function clampCameraInsideRoom(point: Vec3Tuple, bounds: RoomBounds = ROOM_BOUNDS, margin = 0.34): Vec3Tuple {
  return {
    x: Math.max(-bounds.halfWidth + margin, Math.min(bounds.halfWidth - margin, point.x)),
    y: Math.max(bounds.floorY + 0.45, Math.min(bounds.height - margin, point.y)),
    z: Math.max(-bounds.halfDepth + margin, Math.min(bounds.halfDepth - margin, point.z)),
  };
}

export function clampOrbitTargetInsideRoom(point: Vec3Tuple, bounds: RoomBounds = ROOM_BOUNDS): Vec3Tuple {
  return {
    x: Math.max(-bounds.halfWidth + 0.25, Math.min(bounds.halfWidth - 0.25, point.x)),
    y: Math.max(bounds.floorY + 0.25, Math.min(bounds.height - 0.45, point.y)),
    z: Math.max(-bounds.halfDepth + 0.25, Math.min(bounds.halfDepth - 0.25, point.z)),
  };
}

/**
 * Computes organic irregular firelight breathing without harsh strobe flicker.
 */
export function computeFireFlicker(timeSec: number, seed = 0): {
  intensityFactor: number;
  warmthShift: number;
  offsetX: number;
  offsetY: number;
} {
  const t = timeSec + seed * 13.7;
  const slow = Math.sin(t * 1.43) * 0.085 + Math.sin(t * 0.61 + 0.9) * 0.065;
  const mid = Math.sin(t * 3.89 + 1.2) * 0.055 + Math.cos(t * 6.71 + 0.4) * 0.038;
  const flutter = Math.sin(t * 12.1 + 2.1) * 0.022 + Math.cos(t * 17.3 + 0.7) * 0.016;
  const raw = 1 + slow + mid + flutter;
  const intensityFactor = Math.max(0.75, Math.min(1.25, raw));
  const warmthShift = Math.max(-0.08, Math.min(0.08, slow * 0.65 + mid * 0.5));
  const offsetX = Math.sin(t * 2.93) * 0.032 + Math.cos(t * 7.61) * 0.015;
  const offsetY = Math.sin(t * 4.17 + 0.8) * 0.026 + Math.cos(t * 8.43) * 0.011;
  return { intensityFactor, warmthShift, offsetX, offsetY };
}

/**
 * Frame-rate-independent exponential smoothing matching THREE.MathUtils.damp.
 */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  const safeDt = Math.max(0, Math.min(dt, 0.25));
  return current + (target - current) * (1 - Math.exp(-lambda * safeDt));
}
