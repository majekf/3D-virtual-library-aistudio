import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createInitialLibraryCatalog } from './bookModel';
import {
  addBookToCatalog,
  addQuickNoteToBook,
  autoTransitionReadingStatus,
  recordBookReadEvent,
  updateBookInCatalog,
} from './bookOperations';
import { buildBookPages } from './bookPages';
import {
  fnv1aHash,
  hydrateChunkEmbeddings,
  rebuildChunksForCatalog,
  reconcileChunksForCatalog,
} from './chunkIndex';
import {
  doesReadHistoryMatchYear,
  doesWrittenDateMatchRange,
  formatNormalizedYearRange,
  parseReadEvent,
  parseWrittenDate,
} from './dateParser';
import {
  buildLibraryExportZip,
  parseAndValidateImportZip,
  renderBookToMarkdown,
} from './exportZip';
import { migratePersistedState } from './libraryStorage';
import { answerLibraryQuestionOffline, searchLibraryCatalog } from './searchEngine';
import { createLibraryServerApp } from '../../server';

test('dateParser parses exact, approximate, ranges, BCE centuries, and flexible reading dates', () => {
  const exact = parseWrittenDate('1866');
  assert.equal(exact?.yearStart, 1866);
  assert.equal(exact?.yearEnd, 1866);
  assert.equal(exact?.isApproximate, false);

  const approx = parseWrittenDate('okolo 1600');
  assert.equal(approx?.yearStart, 1600);
  assert.equal(approx?.isApproximate, true);

  const range = parseWrittenDate('1605–1615');
  assert.equal(range?.yearStart, 1605);
  assert.equal(range?.yearEnd, 1615);
  assert.equal(formatNormalizedYearRange(range), '1605 – 1615');

  const bce = parseWrittenDate('8. storočie pred Kr.');
  assert.equal(bce?.yearStart, -800);
  assert.equal(bce?.yearEnd, -701);
  assert.equal(doesWrittenDateMatchRange(bce, -850, -700), true);
  assert.equal(doesWrittenDateMatchRange(bce, 1500, 1900), false);

  const readDay = parseReadEvent('14.10.2026');
  assert.equal(readDay?.precision, 'day');
  assert.equal(readDay?.dateIso, '2026-10-14');
  assert.equal(readDay?.year, 2026);

  const readMonth = parseReadEvent('október 2025');
  assert.equal(readMonth?.precision, 'month');
  assert.equal(readMonth?.dateIso, '2025-10');

  const readYear = parseReadEvent('2024');
  assert.equal(readYear?.precision, 'year');
  assert.equal(doesReadHistoryMatchYear([readYear!], 2024), true);
  assert.equal(doesReadHistoryMatchYear([readYear!], 2026), false);
});

test('v1/v2 -> v3 lossless migration preserves books and converts legacy unread & note fields', () => {
  const { books } = createInitialLibraryCatalog();
  const legacyV2 = {
    schemaVersion: 2,
    initialized: true,
    books: [
      {
        ...books[0],
        readingStatus: 'unread',
        note: 'Stará osobná poznámka z verzie 2.',
        notes: undefined,
        authors: undefined,
      },
    ],
  };

  const migrated = migratePersistedState(legacyV2);
  assert.ok(migrated);
  assert.equal(migrated?.schemaVersion, 3);
  const b = migrated!.books[0];
  assert.equal(b.readingStatus, 'wishlist');
  assert.ok(b.authors.length >= 1);
  assert.equal(b.notes.length, 1);
  assert.equal(b.notes[0].text, 'Stará osobná poznámka z verzie 2.');
});

test('buildBookPages omits empty optional fields on minimal books and shares rich sections', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const res = addBookToCatalog(books, { title: 'Len titulok' }, ['left', 'right'], initialSlots, 'only-title');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const built = buildBookPages(res.book);
  assert.equal(built.spreads[0].kind, 'title');
  assert.equal(built.spreads[0].lines.some((l) => l.kind === 'subheading'), false);
  const serialized = JSON.stringify(built.spreads);
  assert.equal(serialized.includes('Neznámy autor'), false);
  assert.equal(serialized.includes('Doba napísania'), false);
});

test('chunkIndex performs deterministic FNV-1a incremental diffing, rebuild, and embedding hydration', async () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const sample = books.slice(0, 3);
  const initialChunks = rebuildChunksForCatalog(sample);
  assert.ok(initialChunks.length >= 3);

  const hydrated = await hydrateChunkEmbeddings(initialChunks, {
    modelName: 'test-embed',
    async embedTexts(texts) {
      return texts.map((t) => [t.length, fnv1aHash(t).charCodeAt(0)]);
    },
  });
  assert.equal(hydrated.updatedCount, initialChunks.length);

  // Add a quick note to the first book and confirm only its note chunk is added while unchanged chunks keep embeddings
  const withNote = addQuickNoteToBook(sample, sample[0].id, {
    title: 'Nová myšlienka',
    text: 'Krása lesného ticha pri rannom daždi.',
    tags: ['les', 'ticho'],
  });
  assert.equal(withNote.ok, true);
  if (!withNote.ok) return;

  const rec = reconcileChunksForCatalog(withNote.books, hydrated.chunks);
  assert.ok(rec.addedOrUpdatedIds.some((id) => id.includes('::note::')));
  const untouched = rec.chunks.find((c) => c.bookId === sample[1].id && c.sourceKind === 'metadata');
  assert.ok(untouched?.embedding, 'Unchanged chunks must retain cached embeddings');

  const afterAdd = addBookToCatalog(withNote.books, { title: 'Nový zväzok', description: 'Krátky opis' }, ['left', 'right'], initialSlots, 'extra-chunk');
  assert.equal(afterAdd.ok, true);
  if (afterAdd.ok) {
    const rec2 = reconcileChunksForCatalog(afterAdd.books, rec.chunks);
    assert.ok(rec2.addedOrUpdatedIds.includes('extra-chunk::metadata'));
  }
});

test('searchLibraryCatalog supports specific, fulltext (notes+chapters), semantic fallback, and Q&A citations', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const added = addBookToCatalog(
    books,
    {
      title: 'Zápisky z horárne',
      authors: ['Matúš Horský'],
      writtenDateRaw: 'okolo 1932',
      genre: 'Eseje',
      tags: ['les', 'pokoj'],
      description: 'Tiché úvahy o živote medzi jedľami.',
      content: {
        summary: 'Zimné večery v drevenici',
        chapters: [{ id: 'ch-1', title: 'Ranná hmla', text: 'Potok šumí pod zasneženou lávkou.' }],
      },
      notes: [
        {
          id: 'n-secret',
          title: 'Dôležitý postreh',
          text: 'Slovo alchymia pokoja sa vracia v tretej kapitole.',
          location: 's. 48',
          tags: ['ticho'],
          kind: 'thought',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    ['left', 'right'],
    initialSlots,
    'horaren-1',
  );
  assert.equal(added.ok, true);
  if (!added.ok) return;

  const chunks = rebuildChunksForCatalog(added.books);

  // Specific mode with no diacritics + typo tolerance
  const spec = searchLibraryCatalog({
    books: added.books,
    chunks,
    filters: { query: 'zapisky z horarne', mode: 'specific' },
  });
  assert.equal(spec.hits[0]?.book.id, 'horaren-1');

  // Fulltext mode finding rare word strictly inside note + returning snippet + matchedNoteId
  const ft = searchLibraryCatalog({
    books: added.books,
    chunks,
    filters: { query: 'alchymia', mode: 'fulltext' },
  });
  assert.equal(ft.hits[0]?.book.id, 'horaren-1');
  assert.equal(ft.hits[0]?.matchedNoteId, 'n-secret');
  assert.ok(ft.hits[0]?.snippet?.toLowerCase().includes('alchymia'));

  // Semantic mode offline Slovak stem/synonym expansion ("priroda" -> matches "les", "hory", "potok")
  const sem = searchLibraryCatalog({
    books: added.books,
    chunks,
    filters: { query: 'priroda a stromy', mode: 'semantic', writtenYearFrom: 1920, writtenYearTo: 1950 },
  });
  assert.ok(sem.hits.some((h) => h.book.id === 'horaren-1'));

  // Offline Q&A returns clickable citation pointing to book + matched note
  const ask = answerLibraryQuestionOffline(added.books, chunks, 'alchymia pokoja');
  assert.equal(ask.usedOfflineFallback, true);
  assert.ok(ask.citations.some((c) => c.bookId === 'horaren-1' && c.noteId === 'n-secret'));
});

test('exportZip creates valid ZIP archive with zaloha.json, knihy/*.md, and obalky/* and roundtrips cleanly', async () => {
  const { books } = createInitialLibraryCatalog();
  const subset = books.slice(0, 3);
  const covers = new Map<string, Blob>([
    [subset[0].id, new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'image/webp' })],
  ]);

  const md = renderBookToMarkdown(subset[0], 'cover.webp');
  assert.ok(md.includes(subset[0].title));
  assert.ok(md.includes('../obalky/cover.webp'));

  const zipBytes = await buildLibraryExportZip(subset, ['extra-1'], covers);
  const restored = await parseAndValidateImportZip(zipBytes);
  assert.equal(restored.bookCount, 3);
  assert.deepEqual(restored.extraBookcases, ['extra-1']);
  assert.equal(restored.covers.size, 1);

  await assert.rejects(() => parseAndValidateImportZip(new Uint8Array([1, 2, 3, 4])));
});

test('Express /api/ai/* server routes validate inputs with Zod and run offline without API keys', async () => {
  const app = await createLibraryServerApp({ attachVite: false });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const statusResp = await fetch(`${base}/api/ai/status`);
    assert.equal(statusResp.status, 200);
    const statusJson = (await statusResp.json()) as { offlineFallbackReady: boolean };
    assert.equal(statusJson.offlineFallbackReady, true);

    // Invalid empty title rejected with HTTP 400
    const badLookup = await fetch(`${base}/api/ai/lookup-book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '' }),
    });
    assert.equal(badLookup.status, 400);

    // Offline outline works cleanly
    const contentResp = await fetch(`${base}/api/ai/suggest-content`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Korene ticha', authors: ['Jana Kováčová'] }),
    });
    assert.equal(contentResp.status, 200);
    const contentJson = (await contentResp.json()) as { ok: boolean; chapters: unknown[] };
    assert.equal(contentJson.ok, true);
    assert.ok(contentJson.chapters.length >= 2);

    // Offline note polish works cleanly
    const noteResp = await fetch(`${base}/api/ai/help-note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookTitle: 'Korene ticha', noteText: 'toto je pekná veta o lese' }),
    });
    assert.equal(noteResp.status, 200);
    const noteJson = (await noteResp.json()) as { ok: boolean; cleanedText: string };
    assert.equal(noteJson.ok, true);
    assert.ok(noteJson.cleanedText.startsWith('T'));

    // Offline Ask endpoint returns citations
    const { books } = createInitialLibraryCatalog();
    const askResp = await fetch(`${base}/api/ai/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Dobšinský rozprávky',
        books: books.slice(0, 8),
        chunks: rebuildChunksForCatalog(books.slice(0, 8)),
      }),
    });
    assert.equal(askResp.status, 200);
    const askJson = (await askResp.json()) as { answer: string; citations: Array<{ bookId: string }> };
    assert.ok(askJson.answer.length > 0);
    assert.ok(Array.isArray(askJson.citations));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('searchLibraryCatalog fulltext finds inflected notes with Slovak stemming and prefix matching (zenevske jazero -> Ženevskom jazere)', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const added = addBookToCatalog(
    books,
    {
      title: 'Romantické cesty po Európe',
      authors: ['Cestovateľ Peter'],
      notes: [
        {
          id: 'note-geneva',
          title: 'Zastávka vo Švajčiarsku',
          text: 'Strávili sme dva týždne pri Ženevskom jazere a obdivovali hory.',
          tags: ['švajčiarsko', 'jazero'],
          kind: 'thought',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    ['left', 'right'],
    initialSlots,
    'book-geneva-1',
  );
  assert.equal(added.ok, true);
  if (!added.ok) return;

  const exactBook = addBookToCatalog(
    added.books,
    {
      title: 'Ženevské jazero',
      authors: ['Geograf'],
    },
    ['left', 'right'],
    initialSlots,
    'book-geneva-exact',
  );
  assert.equal(exactBook.ok, true);
  if (!exactBook.ok) return;

  const res = searchLibraryCatalog({
    books: exactBook.books,
    filters: { query: 'zenevske jazero', mode: 'fulltext' },
  });

  const hitInflected = res.hits.find((h) => h.book.id === 'book-geneva-1');
  assert.ok(hitInflected, 'Query "zenevske jazero" must find note with "Ženevskom jazere" via Slovak stemming');
  assert.equal(hitInflected?.matchedNoteId, 'note-geneva');
  assert.ok(hitInflected?.snippet?.includes('Ženevskom jazere'));

  const hitExact = res.hits.find((h) => h.book.id === 'book-geneva-exact');
  assert.ok(hitExact, 'Exact book match must be found');
  assert.ok(hitExact!.score > hitInflected!.score, 'Exact match must have higher weight/score than inflected match');
});

test('reading status auto-transitions to read when read history is added, and can be changed back', () => {
  const { books, initialSlots } = createInitialLibraryCatalog();
  const added = addBookToCatalog(
    books,
    {
      title: 'Nevinnosť na ceste',
      readingStatus: 'wishlist',
    },
    ['left', 'right'],
    initialSlots,
    'book-status-test',
  );
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.book.readingStatus, 'wishlist');

  const recorded = recordBookReadEvent(added.books, added.book.id, '14.10.2026', 'Výborná kniha');
  assert.equal(recorded.ok, true);
  if (!recorded.ok) return;
  assert.equal(recorded.book.readingStatus, 'read');
  assert.equal(recorded.book.readHistory.length, 1);
  assert.equal(recorded.book.readHistory[0].dateIso, '2026-10-14');

  const reverted = updateBookInCatalog(recorded.books, recorded.book.id, {
    title: recorded.book.title,
    readingStatus: 'reading',
  });
  assert.equal(reverted.ok, true);
  if (!reverted.ok) return;
  assert.equal(reverted.book.readingStatus, 'reading');
  assert.equal(reverted.book.readHistory.length, 1);

  assert.equal(autoTransitionReadingStatus('wishlist', true), 'read');
  assert.equal(autoTransitionReadingStatus('reading', true), 'read');
  assert.equal(autoTransitionReadingStatus('paused', true), 'paused');
  assert.equal(autoTransitionReadingStatus('wishlist', false), 'wishlist');
});
