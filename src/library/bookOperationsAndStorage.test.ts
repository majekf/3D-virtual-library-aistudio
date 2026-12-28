import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUTED_LEATHER_COLORS,
  createInitialLibraryCatalog,
  type BookcaseId,
} from './bookModel';
import {
  addBookToCatalog,
  buildLargeCatalogFixture,
  canRemoveExtraBookcase,
  deleteBookFromCatalog,
  getAvailableGenres,
  getLibraryOccupancy,
  normalizeSearchText,
  searchBooks,
  sortLibraryBooks,
  updateBookInCatalog,
} from './bookOperations';
import {
  LIBRARY_SCHEMA_VERSION,
  LibraryStorageClient,
  applyImportBundle,
  buildExportBundleJson,
  createMemoryStorageBackend,
  migratePersistedState,
  parseAndValidateImportBundle,
} from './libraryStorage';

test('normalizeSearchText and searchBooks ignore diacritics and case across fields', () => {
  assert.equal(normalizeSearchText('Hájnikova ŽENA · Človek'), 'hajnikova zena · clovek');
  const { books } = createInitialLibraryCatalog();

  const noDiacritics = searchBooks(books, { query: 'hajnikova zena' });
  assert.ok(noDiacritics.some((b) => b.title === 'Hájnikova žena'));

  const byAuthor = searchBooks(books, { query: 'dobsinsky' });
  assert.ok(byAuthor.some((b) => b.author.includes('Dobšinský')));

  const byStatus = searchBooks(books, { status: 'reading' });
  assert.ok(byStatus.length > 0);
  assert.ok(byStatus.every((b) => b.readingStatus === 'reading'));

  const genres = getAvailableGenres(books);
  assert.ok(genres.includes('Poézia'));
});

test('addBookToCatalog enforces required title and finds open shelf slot cleanly', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const invalid = addBookToCatalog(books, { title: '   ' }, ['left', 'right'], initialSlots);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.reason, 'invalid-title');

  const added = addBookToCatalog(
    books,
    {
      title: 'Korene ticha',
      author: 'Jana Kováčová',
      year: 2024,
      genre: 'Eseje',
      colorId: MUTED_LEATHER_COLORS[1].id,
      ornament: 'rosette',
      hasCustomCover: true,
    },
    ['left', 'right'],
    initialSlots,
    'custom-1',
  );
  assert.equal(added.ok, true);
  if (added.ok) {
    assert.equal(added.books.length, books.length + 1);
    assert.equal(added.book.id, 'custom-1');
    assert.equal(added.book.binding.ornament, 'rosette');
    assert.equal(added.book.hasCustomCover, true);
  }

  // Title-only minimal book must NOT fabricate year, author, genre, or description
  const minimal = addBookToCatalog(books, { title: 'Iba názov' }, ['left', 'right'], initialSlots, 'min-1');
  assert.equal(minimal.ok, true);
  if (minimal.ok) {
    assert.equal(minimal.book.author, '');
    assert.deepEqual(minimal.book.authors, []);
    assert.equal(minimal.book.year, undefined);
    assert.equal(minimal.book.writtenDate, undefined);
    assert.equal(minimal.book.genre, '');
    assert.equal(minimal.book.description, '');
    assert.equal(minimal.book.readingStatus, 'wishlist');
  }
});

test('updateBookInCatalog and deleteBookFromCatalog preserve immutability and shelf order', () => {
  const { books } = createInitialLibraryCatalog();
  const target = books[0];

  const edited = updateBookInCatalog(books, target.id, {
    title: 'Upravený názov',
    author: 'Nový autor',
    readingStatus: 'read',
    ornament: 'arch',
  });
  assert.equal(edited.ok, true);
  if (edited.ok) {
    assert.equal(edited.book.title, 'Upravený názov');
    assert.equal(edited.book.binding.ornament, 'arch');
    // Original book unaffected
    assert.notEqual(target.title, 'Upravený názov');

    const deleted = deleteBookFromCatalog(edited.books, target.id);
    assert.equal(deleted.deletedBook?.id, target.id);
    assert.equal(deleted.books.length, books.length - 1);
    assert.equal(deleted.books.some((b) => b.id === target.id), false);
  }
});

test('sortLibraryBooks sorts both scoped single bookcase and whole collection cleanly', () => {
  const { books } = createInitialLibraryCatalog();
  const leftOnly = sortLibraryBooks(books, 'title', 'left', ['left', 'right']);
  assert.equal(leftOnly.books.length, books.length);
  const rightBefore = books.filter((b) => b.placement.bookcaseId === 'right');
  const rightAfter = leftOnly.books.filter((b) => b.placement.bookcaseId === 'right');
  assert.equal(rightAfter.length, rightBefore.length);
  assert.deepEqual(
    rightAfter.map((b) => ({ id: b.id, shelf: b.placement.shelfIndex, order: b.placement.order })),
    rightBefore.map((b) => ({ id: b.id, shelf: b.placement.shelfIndex, order: b.placement.order })),
  );

  const allSorted = sortLibraryBooks(books, 'year', 'all', ['left', 'right']);
  assert.equal(allSorted.books.length, books.length);
});

test('occupancy, extra bookcase rules, and 520+ book stress catalog fit cleanly', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const occ2 = getLibraryOccupancy(books, ['left', 'right'], initialSlots);
  assert.ok(occ2.ratio > 0 && occ2.ratio <= 1);
  assert.equal(canRemoveExtraBookcase(books, 'left'), false);
  assert.equal(canRemoveExtraBookcase(books, 'extra-1'), true);

  const fixture = buildLargeCatalogFixture(books, 520);
  assert.ok(fixture.books.length >= 500, `Expected >= 500 books, got ${fixture.books.length}`);
  assert.ok(fixture.activeBookcases.includes('extra-1'));
  assert.ok(fixture.activeBookcases.includes('extra-2'));
  assert.equal(canRemoveExtraBookcase(fixture.books, 'extra-1'), false);

  const activeBcs: BookcaseId[] = ['left', 'right', 'extra-1', 'extra-2'];
  const occ4 = getLibraryOccupancy(fixture.books, activeBcs);
  assert.ok(occ4.usedMeters > occ2.usedMeters);
});

test('LibraryStorageClient saves/loads state + covers and migrates v1 snapshots', async () => {
  const backend = createMemoryStorageBackend();
  const client = new LibraryStorageClient(backend, 'memory');
  const { books } = createInitialLibraryCatalog();
  const sample = books.slice(0, 5);
  const coverBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' });

  await client.saveCover(sample[0].id, coverBlob);
  const ok = await client.saveState({
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    initialized: true,
    initializedMode: 'sample',
    books: sample,
    extraBookcases: ['extra-1'],
    settings: { audioEnabled: true, qualityTier: 'high' },
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(ok, true);

  const loaded = await client.load();
  assert.ok(loaded.state);
  assert.equal(loaded.state?.books.length, 5);
  assert.deepEqual(loaded.state?.extraBookcases, ['extra-1']);
  assert.equal(loaded.covers.has(sample[0].id), true);

  const migrated = migratePersistedState({
    schemaVersion: 1,
    books: sample,
  });
  assert.ok(migrated);
  assert.equal(migrated?.schemaVersion, LIBRARY_SCHEMA_VERSION);
  assert.equal(migrated?.initialized, true);
});

test('export & import validates corrupted files strictly and supports replace + merge modes', async () => {
  const { books } = createInitialLibraryCatalog();
  const subset = books.slice(0, 6);
  const covers = new Map<string, Blob>([
    [subset[0].id, new Blob([new Uint8Array([10, 20, 30])], { type: 'image/webp' })],
  ]);

  const json = await buildExportBundleJson(subset, ['extra-1'], covers);
  const parsed = await parseAndValidateImportBundle(json);
  assert.equal(parsed.bookCount, 6);
  assert.deepEqual(parsed.extraBookcases, ['extra-1']);
  assert.equal(parsed.covers.size, 1);

  // Corrupted files must reject cleanly
  await assert.rejects(() => parseAndValidateImportBundle('{bad json'));
  await assert.rejects(() => parseAndValidateImportBundle(JSON.stringify({ app: 'other-app', books: [] })));
  await assert.rejects(() =>
    parseAndValidateImportBundle(JSON.stringify({ app: 'ticha-citaren', books: [{ title: 'No id' }] })),
  );

  // Replace mode
  const replaced = applyImportBundle({
    mode: 'replace',
    imported: parsed,
    currentBooks: books.slice(0, 2),
    currentExtraBookcases: [],
    currentCovers: new Map(),
  });
  assert.equal(replaced.books.length, 6);
  assert.deepEqual(replaced.extraBookcases, ['extra-1']);
  assert.equal(replaced.covers.size, 1);

  // Merge mode keeps existing + adds imported without ID collision
  const merged = applyImportBundle({
    mode: 'merge',
    imported: parsed,
    currentBooks: subset,
    currentExtraBookcases: [],
    currentCovers: covers,
  });
  assert.equal(merged.books.length, 12);
  const ids = new Set(merged.books.map((b) => b.id));
  assert.equal(ids.size, 12);
});
