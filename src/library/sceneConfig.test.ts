import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESETS,
  ROOM_BOUNDS,
  clampCameraInsideRoom,
  computeFireFlicker,
  dampValue,
  getQualityProfile,
  isPointInsideRoom,
} from './sceneConfig';
import {
  DEFAULT_BOOKCASE_DIMS,
  generateShelfBooks,
} from './bookLayout';

test('all camera presets stay safely inside room bounds with cinematic FOV', () => {
  for (const preset of CAMERA_PRESETS) {
    assert.equal(
      isPointInsideRoom(preset.position, ROOM_BOUNDS, 0.25),
      true,
      `Preset "${preset.id}" camera position must be inside the room`,
    );
    assert.ok(preset.fov >= 36 && preset.fov <= 45, `Preset "${preset.id}" FOV (${preset.fov}) should be cinematic`);
  }
  const hero = CAMERA_PRESETS[0];
  assert.ok(hero.position.y >= 1.1 && hero.position.y <= 1.22, 'Hero eye height should be seated (~1.15m)');
  assert.ok(hero.fov >= 38 && hero.fov <= 42, 'Hero FOV should be 38-42 deg');
});

test('clampCameraInsideRoom pulls exterior coordinates cleanly inward', () => {
  const clamped = clampCameraInsideRoom({ x: 99, y: -5, z: -40 }, ROOM_BOUNDS, 0.3);
  assert.equal(isPointInsideRoom(clamped, ROOM_BOUNDS, 0.25), true);
  assert.ok(clamped.x < ROOM_BOUNDS.halfWidth);
  assert.ok(clamped.z > -ROOM_BOUNDS.halfDepth);
  assert.ok(clamped.y >= 0.45);
});

test('fire flicker stays bounded and smooth over time', () => {
  for (let i = 0; i < 120; i++) {
    const f = computeFireFlicker(i * 0.17, 1);
    assert.ok(f.intensityFactor >= 0.76 && f.intensityFactor <= 1.24);
    assert.ok(Math.abs(f.offsetX) <= 0.05);
    assert.ok(Math.abs(f.offsetY) <= 0.04);
  }
});

test('dampValue approaches target monotonically', () => {
  const a = dampValue(0, 10, 5, 0.05);
  const b = dampValue(a, 10, 5, 0.05);
  assert.ok(a > 0 && a < 10);
  assert.ok(b > a && b < 10);
});

test('software WebGL always uses eco rendering profile without crashing shadows', () => {
  const sw = getQualityProfile('high', true);
  assert.equal(sw.shadowsEnabled, false);
  assert.equal(sw.pixelRatioCap, 1);
  const gpu = getQualityProfile('high', false);
  assert.equal(gpu.shadowsEnabled, true);
  assert.ok(gpu.dustCount > sw.dustCount);
});

test('book layout is deterministic and keeps every book within bay bounds', () => {
  const displaySlots = [
    { bay: 0, shelf: 2, frac: 0.35 },
    { bay: 1, shelf: 3, frac: 0.65 },
  ];
  const booksA = generateShelfBooks(42, DEFAULT_BOOKCASE_DIMS, displaySlots);
  const booksB = generateShelfBooks(42, DEFAULT_BOOKCASE_DIMS, displaySlots);
  assert.equal(booksA.length, booksB.length);
  assert.deepEqual(booksA[0], booksB[0]);
  assert.ok(booksA.length >= 60, 'Expected a richly populated bookcase');

  const halfBay = DEFAULT_BOOKCASE_DIMS.bayInnerWidth / 2;
  for (const b of booksA) {
    assert.ok(b.x - b.width / 2 >= -halfBay - 0.005, `Book ${b.id} overflows left edge`);
    assert.ok(b.x + b.width / 2 <= halfBay + 0.005, `Book ${b.id} overflows right edge`);
    assert.ok(b.height > 0 && b.height <= DEFAULT_BOOKCASE_DIMS.shelfClearHeight);
    assert.ok(b.width > 0 && b.depth > 0);
  }
});

test('standing books in the same shelf segment do not heavily overlap', () => {
  const books = generateShelfBooks(101, DEFAULT_BOOKCASE_DIMS, [{ bay: 0, shelf: 1, frac: 0.5 }]);
  const standing = books.filter((b) => b.bayIndex === 0 && b.shelfIndex === 1 && b.kind === 'standing');
  standing.sort((a, b) => a.x - b.x);
  for (let i = 1; i < standing.length; i++) {
    const prevRight = standing[i - 1].x + standing[i - 1].width / 2;
    const currLeft = standing[i].x - standing[i].width / 2;
    // Allow gap for the display book or tight seam, never deep overlap
    assert.ok(currLeft >= prevRight - 0.004, `Books ${standing[i - 1].id} and ${standing[i].id} overlap`);
  }
});
