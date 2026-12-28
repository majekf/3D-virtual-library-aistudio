import {
  BOOKCASE_CONFIGS,
  MUTED_LEATHER_COLORS,
  canFitBookOnShelf,
  getFreeSegmentsForShelf,
  normalizeAuthors,
  normalizeReadingStatus,
  syncBookDerivedFields,
  type BindingMaterial,
  type BindingOrnament,
  type BookBinding,
  type BookContent,
  type BookDimensions,
  type BookNote,
  type BookNoteKind,
  type BookRecord,
  type BookcaseId,
  type ComputedBookSlot,
  type ProvenanceRecord,
  type ReadingStatus,
  type ShelfKey,
} from './bookModel';
import { DEFAULT_BOOKCASE_DIMS } from './bookLayout';
import {
  getWrittenDateSortYear,
  parseReadEvent,
  parseWrittenDate,
  type ReadEventRecord,
  type WrittenDateInfo,
} from './dateParser';
import { normalizeTextForSearch, searchLibraryCatalog } from './searchEngine';

export type SortCriteria = 'author' | 'title' | 'year' | 'genre' | 'color' | 'height';
export type SortScope = 'all' | BookcaseId;

export interface BookDraftInput {
  title: string;
  authors?: string[];
  author?: string;
  writtenDateRaw?: string;
  year?: number;
  genre?: string;
  language?: string;
  isbn?: string;
  rating?: number;
  tags?: string[];
  description?: string;
  note?: string;
  notes?: BookNote[];
  content?: BookContent;
  readingStatus?: ReadingStatus;
  readHistory?: ReadEventRecord[];
  provenance?: Record<string, ProvenanceRecord>;
  colorId?: string;
  material?: BindingMaterial;
  ornament?: BindingOrnament;
  thickness?: number;
  height?: number;
  depth?: number;
  hasCustomCover?: boolean;
  coverUrl?: string;
}

export interface SearchFilterParams {
  query?: string;
  genre?: string;
  status?: ReadingStatus | 'all';
}

export interface OccupancyReport {
  usedMeters: number;
  totalMeters: number;
  ratio: number;
  estimatedFreeSlots: number;
  shouldOfferExtraBookcase: boolean;
}

export function normalizeSearchText(input: string): string {
  return normalizeTextForSearch(input);
}

export function searchBooks(
  books: readonly BookRecord[],
  params: SearchFilterParams,
): BookRecord[] {
  return searchLibraryCatalog({
    books,
    filters: {
      query: params.query,
      mode: 'specific',
      genre: params.genre,
      status: params.status,
    },
  }).hits.map((h) => h.book);
}

export function getAvailableGenres(books: readonly BookRecord[]): string[] {
  const set = new Set<string>();
  for (const b of books) {
    const g = b.genre.trim();
    if (g) set.add(g);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'sk'));
}

export function getAvailableTags(books: readonly BookRecord[]): string[] {
  const set = new Set<string>();
  for (const b of books) {
    for (const t of b.tags ?? []) {
      if (t.trim()) set.add(t.trim());
    }
    for (const n of b.notes ?? []) {
      for (const t of n.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'sk'));
}

function makeProbeBook(shelf: ShelfKey, dims: BookDimensions): BookRecord {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    id: '__probe__',
    title: 'probe',
    authors: [],
    author: '',
    description: '',
    genre: '',
    language: '',
    note: '',
    notes: [],
    readingStatus: 'wishlist',
    readHistory: [],
    provenance: {},
    binding: {
      color: '#5a4328',
      accentColor: '#c9a664',
      textColor: '#e6cf98',
      material: 'leather',
      ornament: 'fillets',
      paletteIndex: 0,
      hasRaisedBands: true,
      wornLevel: 0.2,
    },
    dimensions: dims,
    placement: { ...shelf, order: 0, mode: 'standing' },
    addedAt: '2026-01-01',
    createdAt: now,
    updatedAt: now,
  };
}

export function getShelfFreeWidth(
  books: readonly BookRecord[],
  shelf: ShelfKey,
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
): number {
  const dummy = makeProbeBook(shelf, { thickness: 0.001, height: 0.22, depth: 0.20 });
  return canFitBookOnShelf(books, dummy, shelf, baselineSlots).freeWidth;
}

export function getLibraryOccupancy(
  books: readonly BookRecord[],
  activeBookcases: readonly BookcaseId[],
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
): OccupancyReport {
  let totalMeters = 0;
  let freeMeters = 0;
  const avgBookStep = 0.030;

  for (const bcId of activeBookcases) {
    const cfg = BOOKCASE_CONFIGS[bcId];
    for (let bay = 0; bay < cfg.dims.bayCount; bay++) {
      for (let shelf = 0; shelf < cfg.dims.shelfBottomYs.length; shelf++) {
        const segs = getFreeSegmentsForShelf(cfg, bay, shelf);
        const avail = segs.reduce((s, seg) => s + (seg.max - seg.min), 0);
        const free = getShelfFreeWidth(books, { bookcaseId: bcId, bayIndex: bay, shelfIndex: shelf }, baselineSlots);
        totalMeters += avail;
        freeMeters += free;
      }
    }
  }

  const usedMeters = Math.max(0, totalMeters - freeMeters);
  const ratio = totalMeters > 0 ? usedMeters / totalMeters : 1;
  const estimatedFreeSlots = Math.floor(freeMeters / avgBookStep);
  const hasUnusedBookcases = activeBookcases.length < 4;

  return {
    usedMeters,
    totalMeters,
    ratio,
    estimatedFreeSlots,
    shouldOfferExtraBookcase: hasUnusedBookcases && (ratio >= 0.86 || estimatedFreeSlots <= 10),
  };
}

export function findOpenShelfSlot(
  books: readonly BookRecord[],
  dims: BookDimensions,
  activeBookcases: readonly BookcaseId[],
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
): { shelf: ShelfKey; order: number } | null {
  const probe = makeProbeBook(
    { bookcaseId: activeBookcases[0] ?? 'left', bayIndex: 0, shelfIndex: 2 },
    dims,
  );

  const shelfPreference = [2, 1, 3, 4, 0];
  const orderedBookcases = [...activeBookcases].reverse();
  for (const bcId of orderedBookcases) {
    const cfg = BOOKCASE_CONFIGS[bcId];
    for (const shelfIndex of shelfPreference) {
      if (shelfIndex >= cfg.dims.shelfBottomYs.length) continue;
      for (let bayIndex = 0; bayIndex < cfg.dims.bayCount; bayIndex++) {
        const shelf: ShelfKey = { bookcaseId: bcId, bayIndex, shelfIndex };
        const fit = canFitBookOnShelf(books, probe, shelf, baselineSlots);
        if (fit.fits) {
          const existing = books.filter(
            (b) => b.placement.bookcaseId === bcId && b.placement.bayIndex === bayIndex && b.placement.shelfIndex === shelfIndex,
          );
          return { shelf, order: existing.length };
        }
      }
    }
  }
  return null;
}

export function buildBindingFromDraft(draft: BookDraftInput): BookBinding {
  const colorOpt =
    MUTED_LEATHER_COLORS.find((c) => c.id === draft.colorId) ??
    MUTED_LEATHER_COLORS[Math.abs(draft.title.length * 7) % MUTED_LEATHER_COLORS.length];
  return {
    color: colorOpt.color,
    accentColor: colorOpt.accentColor,
    textColor: colorOpt.textColor,
    material: draft.material ?? colorOpt.defaultMaterial,
    ornament: draft.ornament ?? 'fillets',
    paletteIndex: colorOpt.paletteIndex,
    hasRaisedBands: (draft.material ?? colorOpt.defaultMaterial) === 'leather',
    wornLevel: 0.25,
  };
}

export type AddBookResult =
  | { ok: true; books: BookRecord[]; book: BookRecord }
  | { ok: false; reason: 'invalid-title' | 'full'; error: string };

function resolveWrittenDateFromDraft(
  writtenDateRaw: string | undefined,
  year: number | undefined,
): WrittenDateInfo | undefined {
  if (typeof writtenDateRaw === 'string') {
    const trimmed = writtenDateRaw.trim();
    if (!trimmed) return undefined;
    return parseWrittenDate(trimmed);
  }
  if (typeof year === 'number' && Number.isFinite(year)) {
    return parseWrittenDate(String(Math.round(year)));
  }
  return undefined;
}

export function autoTransitionReadingStatus(
  currentStatus: ReadingStatus,
  hasReadHistory: boolean,
): ReadingStatus {
  if (hasReadHistory && (currentStatus === 'wishlist' || currentStatus === 'reading')) {
    return 'read';
  }
  return currentStatus;
}

export function addBookToCatalog(
  books: readonly BookRecord[],
  draft: BookDraftInput,
  activeBookcases: readonly BookcaseId[],
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
  explicitId?: string,
): AddBookResult {
  const cleanTitle = draft.title.trim();
  if (!cleanTitle) {
    return { ok: false, reason: 'invalid-title', error: 'Názov knihy je povinný.' };
  }

  const dims: BookDimensions = {
    thickness: Math.max(0.016, Math.min(0.065, draft.thickness ?? 0.032)),
    height: Math.max(0.16, Math.min(DEFAULT_BOOKCASE_DIMS.shelfClearHeight - 0.02, draft.height ?? 0.245)),
    depth: Math.max(0.16, Math.min(0.25, draft.depth ?? 0.21)),
  };

  const target = findOpenShelfSlot(books, dims, activeBookcases, baselineSlots);
  if (!target) {
    return {
      ok: false,
      reason: 'full',
      error: 'Všetky police v aktuálnych knižniciach sú plné. Pridaj ďalšiu knižnicu.',
    };
  }

  const id = explicitId ?? `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const nowDate = nowIso.slice(0, 10);

  const authors = normalizeAuthors(draft.authors, draft.author);
  const writtenDate = resolveWrittenDateFromDraft(draft.writtenDateRaw, draft.year);

  const notes: BookNote[] = Array.isArray(draft.notes)
    ? draft.notes
        .filter((n) => n.text.trim().length > 0)
        .map((n, idx) => ({
          ...n,
          id: n.id || `${id}-note-${idx + 1}`,
          text: n.text.trim(),
          tags: Array.isArray(n.tags) ? n.tags.map((t) => t.trim()).filter(Boolean) : [],
          createdAt: n.createdAt || nowIso,
          updatedAt: n.updatedAt || nowIso,
        }))
    : draft.note?.trim()
      ? [{
          id: `${id}-note-1`,
          text: draft.note.trim(),
          tags: [],
          kind: 'thought',
          createdAt: nowIso,
          updatedAt: nowIso,
        }]
      : [];

  const cleanTags = Array.isArray(draft.tags)
    ? Array.from(new Set(draft.tags.map((t) => t.trim()).filter(Boolean)))
    : undefined;

  const rawReadHistory = Array.isArray(draft.readHistory) ? [...draft.readHistory] : [];
  const baseStatus = normalizeReadingStatus(draft.readingStatus);
  const readingStatus = autoTransitionReadingStatus(baseStatus, rawReadHistory.length > 0);

  const rawBook: BookRecord = {
    id,
    title: cleanTitle,
    authors,
    author: authors.join(', '),
    description: draft.description?.trim() ?? '',
    year: writtenDate?.yearStart,
    writtenDate,
    genre: draft.genre?.trim() ?? '',
    language: draft.language?.trim() ?? '',
    isbn: draft.isbn?.trim() || undefined,
    rating: typeof draft.rating === 'number' && Number.isFinite(draft.rating) && draft.rating > 0
      ? Math.max(1, Math.min(5, Math.round(draft.rating)))
      : undefined,
    tags: cleanTags && cleanTags.length > 0 ? cleanTags : undefined,
    note: notes.map((n) => (n.title ? `${n.title}: ${n.text}` : n.text)).join('\n\n'),
    notes,
    content: draft.content,
    readingStatus,
    readHistory: rawReadHistory,
    provenance: draft.provenance ? { ...draft.provenance } : { metadata: { source: 'human', updatedAt: nowIso } },
    hasCustomCover: Boolean(draft.hasCustomCover),
    ...(draft.coverUrl ? { coverUrl: draft.coverUrl } : {}),
    binding: buildBindingFromDraft(draft),
    dimensions: dims,
    placement: {
      bookcaseId: target.shelf.bookcaseId,
      bayIndex: target.shelf.bayIndex,
      shelfIndex: target.shelf.shelfIndex,
      order: target.order,
      mode: 'standing',
    },
    addedAt: nowDate,
    createdAt: nowIso,
    updatedAt: nowIso,
    isFeaturedClassic: true,
  };

  const newBook = syncBookDerivedFields(rawBook);

  return {
    ok: true,
    books: [...books, newBook],
    book: newBook,
  };
}

export function updateBookInCatalog(
  books: readonly BookRecord[],
  bookId: string,
  patch: BookDraftInput,
): { ok: true; books: BookRecord[]; book: BookRecord } | { ok: false; error: string } {
  const cleanTitle = patch.title.trim();
  if (!cleanTitle) {
    return { ok: false, error: 'Názov knihy nemôže zostať prázdny.' };
  }
  const idx = books.findIndex((b) => b.id === bookId);
  if (idx === -1) {
    return { ok: false, error: 'Kniha sa nenašla.' };
  }

  const prev = books[idx];
  const nowIso = new Date().toISOString();
  const colorOpt = MUTED_LEATHER_COLORS.find((c) => c.id === patch.colorId);
  const nextBinding: BookBinding = colorOpt
    ? {
        ...prev.binding,
        color: colorOpt.color,
        accentColor: colorOpt.accentColor,
        textColor: colorOpt.textColor,
        paletteIndex: colorOpt.paletteIndex,
        material: patch.material ?? prev.binding.material,
        ornament: patch.ornament ?? prev.binding.ornament,
        hasRaisedBands: (patch.material ?? prev.binding.material) === 'leather',
      }
    : {
        ...prev.binding,
        material: patch.material ?? prev.binding.material,
        ornament: patch.ornament ?? prev.binding.ornament,
        hasRaisedBands: (patch.material ?? prev.binding.material) === 'leather',
      };

  const nextAuthors =
    patch.authors !== undefined || patch.author !== undefined
      ? normalizeAuthors(patch.authors, patch.author)
      : prev.authors;

  let nextWrittenDate = prev.writtenDate;
  if (patch.writtenDateRaw !== undefined) {
    nextWrittenDate = patch.writtenDateRaw.trim() ? parseWrittenDate(patch.writtenDateRaw.trim()) : undefined;
  } else if (patch.year !== undefined) {
    nextWrittenDate = Number.isFinite(patch.year) ? parseWrittenDate(String(Math.round(patch.year))) : undefined;
  }

  let nextNotes = prev.notes;
  if (patch.notes !== undefined) {
    nextNotes = patch.notes;
  } else if (patch.note !== undefined) {
    const trimmed = patch.note.trim();
    nextNotes = trimmed
      ? [{
          id: prev.notes[0]?.id ?? `${prev.id}-note-1`,
          title: prev.notes[0]?.title,
          text: trimmed,
          location: prev.notes[0]?.location,
          tags: prev.notes[0]?.tags ?? [],
          kind: prev.notes[0]?.kind ?? 'thought',
          createdAt: prev.notes[0]?.createdAt ?? nowIso,
          updatedAt: nowIso,
        }]
      : [];
  }

  const nextTags = patch.tags !== undefined
    ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)))
    : prev.tags;

  const updatedRaw: BookRecord = {
    ...prev,
    title: cleanTitle,
    authors: nextAuthors,
    author: nextAuthors.join(', '),
    description: patch.description !== undefined ? patch.description.trim() : prev.description,
    writtenDate: nextWrittenDate,
    year: nextWrittenDate?.yearStart,
    genre: patch.genre !== undefined ? patch.genre.trim() : prev.genre,
    language: patch.language !== undefined ? patch.language.trim() : prev.language,
    isbn: patch.isbn !== undefined ? (patch.isbn.trim() || undefined) : prev.isbn,
    rating: patch.rating !== undefined
      ? (patch.rating > 0 ? Math.max(1, Math.min(5, Math.round(patch.rating))) : undefined)
      : prev.rating,
    tags: nextTags && nextTags.length > 0 ? nextTags : undefined,
    notes: nextNotes,
    note: nextNotes.map((n) => (n.title ? `${n.title}: ${n.text}` : n.text)).join('\n\n'),
    content: patch.content !== undefined ? patch.content : prev.content,
    readingStatus: (() => {
      if (patch.readingStatus !== undefined) return normalizeReadingStatus(patch.readingStatus);
      const nextHistory = patch.readHistory !== undefined ? patch.readHistory : prev.readHistory;
      if (nextHistory.length > (prev.readHistory?.length ?? 0)) {
        return autoTransitionReadingStatus(prev.readingStatus, true);
      }
      return prev.readingStatus;
    })(),
    readHistory: patch.readHistory !== undefined ? patch.readHistory : prev.readHistory,
    provenance: patch.provenance !== undefined ? { ...prev.provenance, ...patch.provenance } : prev.provenance,
    hasCustomCover: patch.hasCustomCover !== undefined ? patch.hasCustomCover : prev.hasCustomCover,
    coverUrl: patch.hasCustomCover === false ? undefined : (patch.coverUrl ?? prev.coverUrl),
    binding: nextBinding,
    updatedAt: nowIso,
  };

  const updated = syncBookDerivedFields(updatedRaw);
  const nextBooks = books.map((b, i) => (i === idx ? updated : b));
  return { ok: true, books: nextBooks, book: updated };
}

export function recordBookReadEvent(
  books: readonly BookRecord[],
  bookId: string,
  rawDate: string,
  impression?: string,
): { ok: true; books: BookRecord[]; book: BookRecord; event: ReadEventRecord } | { ok: false; error: string } {
  const parsed = parseReadEvent(rawDate);
  if (!parsed) {
    return { ok: false, error: 'Nepodarilo sa rozpoznať dátum čítania.' };
  }
  const idx = books.findIndex((b) => b.id === bookId);
  if (idx === -1) {
    return { ok: false, error: 'Kniha sa nenašla.' };
  }
  const prev = books[idx];
  const event: ReadEventRecord = {
    ...parsed,
    ...(impression?.trim() ? { impression: impression.trim() } : {}),
  };
  const nextHistory = [...(prev.readHistory ?? []), event];
  const nextStatus = autoTransitionReadingStatus(prev.readingStatus, true);
  const nowIso = new Date().toISOString();
  const updated = syncBookDerivedFields({
    ...prev,
    readHistory: nextHistory,
    readingStatus: nextStatus,
    updatedAt: nowIso,
  });
  const nextBooks = books.map((b, i) => (i === idx ? updated : b));
  return { ok: true, books: nextBooks, book: updated, event };
}

export function addQuickNoteToBook(
  books: readonly BookRecord[],
  bookId: string,
  noteInput: {
    title?: string;
    text: string;
    location?: string;
    tags?: string[];
    kind?: BookNoteKind;
  },
): { ok: true; books: BookRecord[]; book: BookRecord; note: BookNote } | { ok: false; error: string } {
  const trimmed = noteInput.text.trim();
  if (!trimmed) {
    return { ok: false, error: 'Text poznámky nemôže byť prázdny.' };
  }
  const idx = books.findIndex((b) => b.id === bookId);
  if (idx === -1) {
    return { ok: false, error: 'Kniha sa nenašla.' };
  }
  const prev = books[idx];
  const nowIso = new Date().toISOString();
  const note: BookNote = {
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: noteInput.title?.trim() || undefined,
    text: trimmed,
    location: noteInput.location?.trim() || undefined,
    tags: Array.isArray(noteInput.tags) ? noteInput.tags.map((t) => t.trim()).filter(Boolean) : [],
    kind: noteInput.kind ?? 'thought',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const updated = syncBookDerivedFields({
    ...prev,
    notes: [...(prev.notes ?? []), note],
    updatedAt: nowIso,
  });

  const nextBooks = books.map((b, i) => (i === idx ? updated : b));
  return { ok: true, books: nextBooks, book: updated, note };
}

export function deleteBookFromCatalog(
  books: readonly BookRecord[],
  bookId: string,
): { books: BookRecord[]; deletedBook: BookRecord | null } {
  const target = books.find((b) => b.id === bookId) ?? null;
  if (!target) {
    return { books: [...books], deletedBook: null };
  }

  const remaining = books
    .filter((b) => b.id !== bookId)
    .map((b) => ({ ...b, placement: { ...b.placement } }));

  const sameShelf = remaining
    .filter(
      (b) =>
        b.placement.bookcaseId === target.placement.bookcaseId &&
        b.placement.bayIndex === target.placement.bayIndex &&
        b.placement.shelfIndex === target.placement.shelfIndex,
    )
    .sort((a, b) => a.placement.order - b.placement.order);
  sameShelf.forEach((b, i) => {
    b.placement.order = i;
  });

  return { books: remaining, deletedBook: target };
}

function compareBooksByCriteria(a: BookRecord, b: BookRecord, criteria: SortCriteria): number {
  let cmp = 0;
  switch (criteria) {
    case 'author':
      cmp = (a.author || '\uffff').localeCompare(b.author || '\uffff', 'sk');
      break;
    case 'title':
      cmp = a.title.localeCompare(b.title, 'sk');
      break;
    case 'year': {
      const yrA = getWrittenDateSortYear(a.writtenDate) ?? a.year ?? 99999;
      const yrB = getWrittenDateSortYear(b.writtenDate) ?? b.year ?? 99999;
      cmp = yrA - yrB;
      break;
    }
    case 'genre':
      cmp = (a.genre || '\uffff').localeCompare(b.genre || '\uffff', 'sk');
      break;
    case 'color':
      cmp = a.binding.paletteIndex - b.binding.paletteIndex || a.binding.color.localeCompare(b.binding.color);
      break;
    case 'height':
      cmp = b.dimensions.height - a.dimensions.height;
      break;
  }
  if (cmp !== 0) return cmp;
  return a.title.localeCompare(b.title, 'sk') || a.id.localeCompare(b.id);
}

export function sortLibraryBooks(
  books: readonly BookRecord[],
  criteria: SortCriteria,
  scope: SortScope,
  activeBookcases: readonly BookcaseId[],
): { books: BookRecord[]; touchedBookcases: BookcaseId[] } {
  const targetBookcases: BookcaseId[] =
    scope === 'all' ? [...activeBookcases] : activeBookcases.includes(scope) ? [scope] : [];
  if (targetBookcases.length === 0) {
    return { books: [...books], touchedBookcases: [] };
  }

  const targetSet = new Set<BookcaseId>(targetBookcases);
  const untouched = books
    .filter((b) => !targetSet.has(b.placement.bookcaseId))
    .map((b) => ({ ...b, placement: { ...b.placement } }));

  const toSort = books
    .filter((b) => targetSet.has(b.placement.bookcaseId))
    .map((b) => ({
      ...b,
      placement: {
        ...b.placement,
        mode: b.placement.mode === 'stacked' ? ('standing' as const) : b.placement.mode,
      },
    }))
    .sort((a, b) => compareBooksByCriteria(a, b, criteria));

  const shelves: Array<{ key: ShelfKey; used: number; avail: number; count: number }> = [];
  for (const bcId of targetBookcases) {
    const cfg = BOOKCASE_CONFIGS[bcId];
    for (let shelf = cfg.dims.shelfBottomYs.length - 1; shelf >= 0; shelf--) {
      for (let bay = 0; bay < cfg.dims.bayCount; bay++) {
        const segs = getFreeSegmentsForShelf(cfg, bay, shelf);
        const avail = segs.reduce((s, seg) => s + (seg.max - seg.min), 0);
        shelves.push({ key: { bookcaseId: bcId, bayIndex: bay, shelfIndex: shelf }, used: 0, avail, count: 0 });
      }
    }
  }

  let sIdx = 0;
  for (const book of toSort) {
    const needed = book.dimensions.thickness + 0.0025;
    while (sIdx < shelves.length - 1 && shelves[sIdx].used + needed > shelves[sIdx].avail - 0.004) {
      sIdx++;
    }
    const targetShelf = shelves[sIdx];
    book.placement = {
      bookcaseId: targetShelf.key.bookcaseId,
      bayIndex: targetShelf.key.bayIndex,
      shelfIndex: targetShelf.key.shelfIndex,
      order: targetShelf.count,
      mode: 'standing',
    };
    targetShelf.used += needed;
    targetShelf.count++;
  }

  return {
    books: [...untouched, ...toSort],
    touchedBookcases: targetBookcases,
  };
}

export function canRemoveExtraBookcase(books: readonly BookRecord[], id: BookcaseId): boolean {
  if (id === 'left' || id === 'right') return false;
  return !books.some((b) => b.placement.bookcaseId === id);
}

export function buildLargeCatalogFixture(baseBooks: readonly BookRecord[], targetTotal = 520): {
  books: BookRecord[];
  activeBookcases: BookcaseId[];
} {
  const activeBookcases: BookcaseId[] = ['left', 'right', 'extra-1', 'extra-2'];
  let list = baseBooks.map((b) => ({ ...b, placement: { ...b.placement } }));
  let i = 1;
  while (list.length < targetTotal) {
    const color = MUTED_LEATHER_COLORS[i % MUTED_LEATHER_COLORS.length];
    const res = addBookToCatalog(
      list,
      {
        title: `Zväzok archívu ${i}`,
        authors: [`Archívny autor ${(i % 24) + 1}`],
        writtenDateRaw: String(1840 + (i % 150)),
        genre: i % 2 === 0 ? 'Klasický román' : 'História',
        colorId: color.id,
        thickness: 0.018 + (i % 4) * 0.003,
        height: 0.19 + (i % 5) * 0.018,
      },
      activeBookcases,
      undefined,
      `stress-${i}`,
    );
    if (!res.ok) break;
    list = res.books;
    i++;
  }
  return { books: list, activeBookcases };
}
