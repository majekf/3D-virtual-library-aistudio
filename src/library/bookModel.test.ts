import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKCASE_CONFIGS,
  CLASSIC_BOOKS_SEED,
  canFitBookOnShelf,
  computeNeighborShifts,
  computeShelfLayout,
  createInitialLibraryCatalog,
  findNearestInsertSlot,
  getAdjacentBookId,
  getAdjacentShelfTarget,
  getShelfAvailableWidth,
  moveBookToSlot,
  type BookRecord,
} from './bookModel';

test('initial catalog covers every book with complete schema and unique IDs', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  assert.ok(books.length >= 120, `Expected full library catalog, got ${books.length}`);
  assert.equal(books.length, initialSlots.size);

  const ids = new Set<string>();
  const featuredTitles = new Set<string>();

  for (const b of books) {
    assert.ok(!ids.has(b.id), `Duplicate book id: ${b.id}`);
    ids.add(b.id);
    assert.ok(b.title.length > 0);
    assert.ok(b.author.length > 0);
    if (b.isFeaturedClassic) {
      assert.ok(b.description.length > 0);
    } else {
      assert.ok(typeof b.description === 'string');
    }
    assert.ok(typeof b.year === 'number' && b.year >= 1300 && b.year <= 2026);
    assert.ok(b.genre.length > 0);
    assert.ok(b.language.length > 0);
    assert.ok(['wishlist', 'reading', 'read', 'paused'].includes(b.readingStatus));
    assert.ok(b.dimensions.thickness > 0 && b.dimensions.height > 0 && b.dimensions.depth > 0);
    assert.ok(b.binding.color.startsWith('#'));
    assert.ok(b.addedAt.match(/^\d{4}-\d{2}-\d{2}$/));
    assert.ok(initialSlots.has(b.id));
    if (b.isFeaturedClassic) featuredTitles.add(b.title);
  }

  for (const classic of CLASSIC_BOOKS_SEED) {
    assert.ok(featuredTitles.has(classic.title), `Missing featured classic: ${classic.title}`);
  }
});

test('computeShelfLayout keeps baseline slots intact and parts neighbors cleanly for a gap', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const shelf = { bookcaseId: 'left' as const, bayIndex: 0, shelfIndex: 1 };

  const baseline = computeShelfLayout(books, shelf, { baselineSlots: initialSlots });
  assert.ok(baseline.length >= 6);

  const withGap = computeShelfLayout(books, shelf, {
    gapAtOrder: 2,
    gapWidth: 0.04,
    baselineSlots: initialSlots,
  });
  assert.equal(withGap.length, baseline.length);
  // Book at index 2 should shift rightward relative to index 1
  assert.ok(withGap[2].x - withGap[1].x > 0.03);
});

test('computeNeighborShifts gently pushes immediate left and right neighbors apart', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const shelf = { bookcaseId: 'left' as const, bayIndex: 0, shelfIndex: 1 };
  const slots = computeShelfLayout(books, shelf, { baselineSlots: initialSlots })
    .filter((s) => s.mode !== 'stacked')
    .sort((a, b) => a.x - b.x);

  const target = slots[2];
  const shifts = computeNeighborShifts(slots, target.bookId, 0.008);
  assert.equal(shifts.size, 2);
  assert.ok((shifts.get(slots[1].bookId)?.shiftX ?? 0) < 0);
  assert.ok((shifts.get(slots[3].bookId)?.shiftX ?? 0) > 0);
  assert.ok((shifts.get(slots[1].bookId)?.tiltZDelta ?? 0) > 0);
  assert.ok((shifts.get(slots[3].bookId)?.tiltZDelta ?? 0) < 0);
});

test('findNearestInsertSlot picks accurate order positions across a shelf row', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const shelf = { bookcaseId: 'left' as const, bayIndex: 0, shelfIndex: 1 };
  const slots = computeShelfLayout(books, shelf, { baselineSlots: initialSlots })
    .filter((s) => s.mode !== 'stacked')
    .sort((a, b) => a.x - b.x);

  assert.equal(findNearestInsertSlot(slots, -10).order, 0);
  assert.equal(findNearestInsertSlot(slots, 10).order, slots.length);
  const mid = findNearestInsertSlot(slots, (slots[1].x + slots[2].x) / 2);
  assert.equal(mid.order, 2);
});

test('moveBookToSlot rejects when target shelf is full without mutating catalog', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const targetShelf = { bookcaseId: 'right' as const, bayIndex: 1, shelfIndex: 0 };
  const avail = getShelfAvailableWidth('right', 1, 0);

  // Fill target shelf artificially with wide synthetic folio books
  const fillers: BookRecord[] = [];
  let sum = 0;
  let k = 0;
  while (sum < avail - 0.005) {
    const w = 0.08;
    fillers.push({
      ...books[0],
      id: `filler-${k++}`,
      dimensions: { thickness: w, height: 0.24, depth: 0.20 },
      placement: { bookcaseId: 'right', bayIndex: 1, shelfIndex: 0, order: 100 + k, mode: 'standing' },
    });
    sum += w + 0.0025;
  }

  const crowded = [...books.filter((b) => !(b.placement.bookcaseId === 'right' && b.placement.bayIndex === 1 && b.placement.shelfIndex === 0)), ...fillers];
  const candidate = crowded.find((b) => b.placement.bookcaseId === 'left' && b.placement.shelfIndex === 2 && b.placement.mode === 'standing')!;

  const fit = canFitBookOnShelf(crowded, candidate, targetShelf, initialSlots);
  assert.equal(fit.fits, false);

  const res = moveBookToSlot(crowded, candidate.id, targetShelf, 0, initialSlots);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.reason, 'full');
  // Original candidate must remain on left bookcase untouched
  assert.equal(candidate.placement.bookcaseId, 'left');
});

test('moveBookToSlot succeeds moving across bookcases when space is available', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const targetShelf = { bookcaseId: 'right' as const, bayIndex: 0, shelfIndex: 4 };

  // Remove books from targetShelf except one so there is plenty of room
  const targetSample = books.find((b) => b.placement.bookcaseId === 'right' && b.placement.bayIndex === 0 && b.placement.shelfIndex === 4 && b.placement.mode === 'standing')!;
  const pruned = books.filter(
    (b) =>
      !(b.placement.bookcaseId === 'right' && b.placement.bayIndex === 0 && b.placement.shelfIndex === 4) ||
      b.id === targetSample.id,
  );
  const moving = pruned.find((b) => b.placement.bookcaseId === 'left' && b.placement.shelfIndex === 1 && b.placement.mode === 'standing')!;

  const res = moveBookToSlot(pruned, moving.id, targetShelf, 0, initialSlots);
  assert.equal(res.ok, true);
  if (res.ok) {
    const movedBook = res.books.find((b) => b.id === moving.id)!;
    assert.equal(movedBook.placement.bookcaseId, 'right');
    assert.equal(movedBook.placement.bayIndex, 0);
    assert.equal(movedBook.placement.shelfIndex, 4);
    assert.equal(movedBook.placement.order, 0);
    // Original object untouched
    assert.equal(moving.placement.bookcaseId, 'left');
  }
});

test('keyboard navigation traverses neighbors, shelves, and both bookcases', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const startId = getAdjacentBookId(books, initialSlots, null, 'right');
  assert.ok(startId);
  const rightId = getAdjacentBookId(books, initialSlots, startId, 'right');
  assert.ok(rightId);
  const backLeftId = getAdjacentBookId(books, initialSlots, rightId, 'left');
  assert.equal(backLeftId, startId);

  const upId = getAdjacentBookId(books, initialSlots, startId, 'up');
  assert.ok(upId);
  if (upId && upId !== startId) {
    assert.equal(initialSlots.get(upId)!.shelfIndex, initialSlots.get(startId!)!.shelfIndex + 1);
  }

  const nextBay = getAdjacentShelfTarget({ bookcaseId: 'left', bayIndex: 1, shelfIndex: 2 }, 'right');
  assert.equal(nextBay.bookcaseId, 'right');
  assert.equal(nextBay.bayIndex, 0);
  const topClamped = getAdjacentShelfTarget({ bookcaseId: 'left', bayIndex: 0, shelfIndex: BOOKCASE_CONFIGS.left.dims.shelfBottomYs.length - 1 }, 'up');
  assert.equal(topClamped.shelfIndex, BOOKCASE_CONFIGS.left.dims.shelfBottomYs.length - 1);
});
