import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  BookText,
  Eye,
  MessageSquareQuote,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  READING_STATUS_LABELS,
  getBookcaseLabel,
  type BookRecord,
  type BookcaseId,
  type ReadingStatus,
} from '../library/bookModel';
import {
  getAvailableGenres,
  getAvailableTags,
  type SortCriteria,
  type SortScope,
} from '../library/bookOperations';
import type { LibraryChunk } from '../library/chunkIndex';
import { formatWrittenDateSummary } from '../library/dateParser';
import { requestAskLibrary } from '../library/aiClient';
import {
  searchLibraryCatalog,
  type LibraryAskResult,
  type LibrarySearchMode,
} from '../library/searchEngine';

export interface LibraryCatalogModalProps {
  open: boolean;
  books: readonly BookRecord[];
  chunks: readonly LibraryChunk[];
  activeBookcases: readonly BookcaseId[];
  canUndoSort: boolean;
  onClose: () => void;
  onAddNew: () => void;
  onLocateBook: (bookId: string) => void;
  onOpenBook: (bookId: string) => void;
  onReadCalm: (bookId: string, opts?: { noteId?: string; chapterId?: string }) => void;
  onEditBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onSortBooks: (criteria: SortCriteria, scope: SortScope) => void;
  onUndoSort: () => void;
}

const SORT_OPTIONS: ReadonlyArray<{ id: SortCriteria; label: string }> = [
  { id: 'author', label: 'Podľa autora' },
  { id: 'title', label: 'Podľa názvu' },
  { id: 'year', label: 'Podľa doby vzniku' },
  { id: 'genre', label: 'Podľa žánru' },
  { id: 'color', label: 'Podľa farby väzby' },
  { id: 'height', label: 'Podľa výšky' },
];

const SEARCH_MODES: ReadonlyArray<{ id: LibrarySearchMode; label: string }> = [
  { id: 'specific', label: 'Presné' },
  { id: 'fulltext', label: 'V texte a poznámkach' },
  { id: 'semantic', label: 'Podľa významu' },
];

const EXAMPLE_QUESTIONS = [
  'Ktoré knihy sa venujú pokoju, prírode alebo tichu?',
  'Čo som si zapísal o pamäti alebo rodine?',
  'Aké knihy mám rozčítané alebo chcem čítať?',
];

export function LibraryCatalogModal({
  open,
  books,
  chunks,
  activeBookcases,
  canUndoSort,
  onClose,
  onAddNew,
  onLocateBook,
  onOpenBook,
  onReadCalm,
  onEditBook,
  onDeleteBook,
  onSortBooks,
  onUndoSort,
}: LibraryCatalogModalProps) {
  const [activeTab, setActiveTab] = useState<'catalog' | 'ask'>('catalog');
  const [searchMode, setSearchMode] = useState<LibrarySearchMode>('specific');
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [writtenFromText, setWrittenFromText] = useState('');
  const [writtenToText, setWrittenToText] = useState('');
  const [readYearText, setReadYearText] = useState('');

  const [sortCriteria, setSortCriteria] = useState<SortCriteria>('author');
  const [sortScope, setSortScope] = useState<SortScope>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Ask the library state
  const [askQuestion, setAskQuestion] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askResult, setAskResult] = useState<LibraryAskResult | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmDeleteId(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [open, onClose, confirmDeleteId]);

  const genres = useMemo(() => getAvailableGenres(books), [books]);
  const tags = useMemo(() => getAvailableTags(books), [books]);

  const parseOptNum = (raw: string): number | null => {
    const clean = raw.trim();
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) ? Math.round(n) : null;
  };

  const searchResponse = useMemo(
    () =>
      searchLibraryCatalog({
        books,
        chunks,
        filters: {
          query,
          mode: searchMode,
          genre: genreFilter,
          status: statusFilter,
          tag: tagFilter,
          writtenYearFrom: parseOptNum(writtenFromText),
          writtenYearTo: parseOptNum(writtenToText),
          readYear: parseOptNum(readYearText),
        },
      }),
    [books, chunks, query, searchMode, genreFilter, statusFilter, tagFilter, writtenFromText, writtenToText, readYearText],
  );

  const handleAskSubmit = async (e?: FormEvent, presetQ?: string) => {
    e?.preventDefault();
    const q = (presetQ ?? askQuestion).trim();
    if (!q) return;
    if (presetQ) setAskQuestion(presetQ);
    setAskBusy(true);
    try {
      const res = await requestAskLibrary({ question: q, books, chunks });
      setAskResult(res);
    } finally {
      setAskBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kartotéka, vyhľadávanie a otázky knižnici"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090705]/78 px-3 py-4"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] flex flex-col px-5 sm:px-6 py-5 rounded-sm border border-[#b58d46]/40 shadow-2xl text-[#eadec7]"
        style={{ backgroundColor: 'rgba(18, 13, 10, 0.98)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#b58d46]/25">
          <div>
            <h2 className="font-book text-xl sm:text-2xl text-[#f4ead7]">
              Kartotéka knižnice
            </h2>
            <p className="font-ui text-xs text-[#b5a184] mt-0.5">
              {books.length === 0
                ? 'Police sú pripravené na prvé knihy.'
                : `V čitárni sa nachádza ${books.length} zväzkov.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Primary modal mode switcher */}
            <div className="inline-flex rounded-sm border border-[#b58d46]/30 bg-[#0e0a07] p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                className={`px-3 py-1 rounded-xs font-ui text-xs cursor-pointer ${
                  activeTab === 'catalog'
                    ? 'bg-[#c99b4f]/25 text-[#f6ebd7]'
                    : 'text-[#bfa98a] hover:text-[#f4ead7]'
                }`}
              >
                Kartotéka
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ask')}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-xs font-ui text-xs cursor-pointer ${
                  activeTab === 'ask'
                    ? 'bg-[#c99b4f]/25 text-[#f6ebd7]'
                    : 'text-[#bfa98a] hover:text-[#f4ead7]'
                }`}
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Opýtaj sa knižnice</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pridať knihu</span>
            </button>
            <button
              type="button"
              aria-label="Zavrieť katalóg"
              onClick={onClose}
              className="p-1.5 text-[#b8a182] hover:text-[#f5ebd9] cursor-pointer rounded-sm"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {books.length === 0 ? (
          <div className="py-14 px-4 text-center">
            <BookOpen className="w-9 h-9 text-[#c99b4f]/70 mx-auto mb-3" aria-hidden="true" />
            <h3 className="font-book text-xl text-[#f2e7d3]">Tichá čitáreň zatiaľ čaká na prvý príbeh</h3>
            <p className="font-book italic text-sm text-[#bfa98a] max-w-md mx-auto mt-1.5">
              Pridaj svoju prvú knihu alebo si obnov zbierku zo zálohy v časti Police a záloha.
            </p>
            <button
              type="button"
              onClick={onAddNew}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Pridať prvú knihu</span>
            </button>
          </div>
        ) : activeTab === 'ask' ? (
          /* Ask the Library Tab */
          <div className="mt-4 flex-1 overflow-y-auto space-y-4 pr-1">
            <form onSubmit={(e) => void handleAskSubmit(e)} className="flex flex-wrap gap-2">
              <input
                type="text"
                autoFocus
                value={askQuestion}
                onChange={(e) => setAskQuestion(e.target.value)}
                placeholder="Opýtaj sa na témy, poznámky, autorov alebo súvislosti v tvojej knižnici..."
                aria-label="Otázka pre tvoju knižnicu"
                className="flex-1 min-w-[240px] px-3.5 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/35 text-sm font-book text-[#f4ead7] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
              />
              <button
                type="submit"
                disabled={askBusy || !askQuestion.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer disabled:opacity-50"
              >
                <MessageSquareQuote className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{askBusy ? 'Premýšľam...' : 'Opýtať sa'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-ui text-[11px] text-[#9f896c] mr-1">Skús napríklad:</span>
              {EXAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleAskSubmit(undefined, q)}
                  className="px-2.5 py-1 rounded-sm border border-[#b58d46]/25 bg-[#140e0b] hover:border-[#b58d46]/55 font-ui text-[11px] text-[#d9c4a3] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {askResult && (
              <div className="space-y-4">
                <div className="p-4 rounded-sm border border-[#b58d46]/35 bg-[#150f0b] space-y-2">
                  {askResult.notice && (
                    <p className="font-ui text-[11px] text-[#b59c77]">{askResult.notice}</p>
                  )}
                  <p className="font-book text-base text-[#f5ebd9] leading-relaxed whitespace-pre-line">
                    {askResult.answer}
                  </p>
                </div>

                {askResult.citations.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-ui text-xs uppercase tracking-wider text-[#bfa274]">
                      Citované knihy a zápisky
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {askResult.citations.map((c, idx) => (
                        <div
                          key={`${c.bookId}-${idx}`}
                          className="p-3 rounded-sm border border-[#b58d46]/28 bg-[#120d0a] flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-book text-base text-[#f4ead7] truncate">{c.title}</p>
                              <span className="font-ui text-[10px] px-1.5 py-0.5 rounded-xs bg-[#c99b4f]/18 text-[#e4c68b] shrink-0">
                                {c.sourceLabel}
                              </span>
                            </div>
                            {c.author && (
                              <p className="font-book italic text-xs text-[#bfa98a]">{c.author}</p>
                            )}
                            <p className="font-ui text-xs text-[#d6c2a5] mt-1.5 line-clamp-3">
                              {c.excerpt}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-1.5 border-t border-[#b58d46]/15">
                            <button
                              type="button"
                              onClick={() => onReadCalm(c.bookId, { noteId: c.noteId, chapterId: c.chapterId })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-[#c99b4f]/20 hover:bg-[#c99b4f]/32 font-ui text-[11px] text-[#f5ebd9] cursor-pointer"
                            >
                              <BookText className="w-3 h-3" aria-hidden="true" />
                              <span>Otvoriť zápis</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenBook(c.bookId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b58d46]/30 hover:bg-[#ffffff]/5 font-ui text-[11px] text-[#dfd0b6] cursor-pointer"
                            >
                              <BookOpen className="w-3 h-3" aria-hidden="true" />
                              <span>Otvoriť v 3D</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Catalog & 3 Search Modes Tab */
          <>
            {/* Search Mode Pills + Query Input */}
            <div className="mt-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-ui text-[11px] text-[#9f896c] mr-1">Spôsob hľadania:</span>
                {SEARCH_MODES.map((m) => {
                  const active = searchMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSearchMode(m.id)}
                      className={`px-2.5 py-1 rounded-sm border font-ui text-xs cursor-pointer ${
                        active
                          ? 'border-[#d4a85a] bg-[#c99b4f]/24 text-[#f8eedb]'
                          : 'border-[#b58d46]/25 bg-[#0f0b08] text-[#bfa98a] hover:text-[#f0e3cb]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1fr_160px_160px_160px] gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#9f896c] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      searchMode === 'specific'
                        ? 'Názov, autor, ISBN alebo štítok (aj bez diakritiky)...'
                        : searchMode === 'fulltext'
                          ? 'Hľadať v popisoch, kapitolách a poznámkach...'
                          : 'Zadaj tému alebo myšlienku (napr. odvaha, dážď, pamäť)...'
                    }
                    aria-label="Hľadať v knižnici"
                    className="w-full pl-9 pr-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/35 text-xs font-ui text-[#f3e7d2] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as ReadingStatus | 'all')}
                  aria-label="Filtrovať podľa stavu čítania"
                  className="px-2.5 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                >
                  <option value="all" className="bg-[#120d0a]">Všetky stavy</option>
                  {(Object.keys(READING_STATUS_LABELS) as ReadingStatus[]).map((st) => (
                    <option key={st} value={st} className="bg-[#120d0a]">
                      {READING_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>

                <select
                  value={genreFilter}
                  onChange={(e) => setGenreFilter(e.target.value)}
                  aria-label="Filtrovať podľa žánru"
                  className="px-2.5 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                >
                  <option value="all" className="bg-[#120d0a]">Všetky žánre</option>
                  {genres.map((g) => (
                    <option key={g} value={g} className="bg-[#120d0a]">{g}</option>
                  ))}
                </select>

                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="Filtrovať podľa štítku"
                  className="px-2.5 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                >
                  <option value="all" className="bg-[#120d0a]">Všetky štítky</option>
                  {tags.map((t) => (
                    <option key={t} value={t} className="bg-[#120d0a]">{t}</option>
                  ))}
                </select>
              </div>

              {/* Year filters + Sort Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm border border-[#b58d46]/20 bg-[#0e0a07]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-ui text-[11px] text-[#9f896c]">Rok vzniku:</span>
                  <input
                    type="number"
                    value={writtenFromText}
                    onChange={(e) => setWrittenFromText(e.target.value)}
                    placeholder="Od"
                    aria-label="Rok vzniku od"
                    className="w-16 px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#efe3cd]"
                  />
                  <input
                    type="number"
                    value={writtenToText}
                    onChange={(e) => setWrittenToText(e.target.value)}
                    placeholder="Do"
                    aria-label="Rok vzniku do"
                    className="w-16 px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#efe3cd]"
                  />
                  <span className="font-ui text-[11px] text-[#9f896c] ml-1">Prečítané v:</span>
                  <input
                    type="number"
                    value={readYearText}
                    onChange={(e) => setReadYearText(e.target.value)}
                    placeholder="Rok"
                    aria-label="Prečítané v roku"
                    className="w-16 px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#efe3cd]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-ui text-[11px] text-[#b5a184]">Zoradiť:</span>
                  <select
                    value={sortCriteria}
                    onChange={(e) => setSortCriteria(e.target.value as SortCriteria)}
                    aria-label="Kritérium zoradenia"
                    className="px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#efe3cd]"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#120d0a]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sortScope}
                    onChange={(e) => setSortScope(e.target.value as SortScope)}
                    aria-label="Rozsah zoradenia"
                    className="px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#efe3cd]"
                  >
                    <option value="all" className="bg-[#120d0a]">Celá zbierka</option>
                    {activeBookcases.map((bcId) => (
                      <option key={bcId} value={bcId} className="bg-[#120d0a]">
                        {getBookcaseLabel(bcId)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onSortBooks(sortCriteria, sortScope)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-[#c99b4f]/45 bg-[#c99b4f]/16 hover:bg-[#c99b4f]/28 font-ui text-xs text-[#f3e6cf] cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Zoradiť police</span>
                  </button>
                  {canUndoSort && (
                    <button
                      type="button"
                      onClick={onUndoSort}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b58d46]/30 hover:bg-[#ffffff]/5 font-ui text-xs text-[#d9bc88] cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Vrátiť späť</span>
                    </button>
                  )}
                  <span className="font-ui text-[11px] tabular-nums text-[#9f896c]">
                    {searchResponse.hits.length} / {books.length}
                  </span>
                </div>
              </div>
            </div>

            {searchResponse.usedFallbackNotice && query.trim() && (
              <p className="mt-2 font-ui text-[11px] text-[#bfa274]">
                {searchResponse.usedFallbackNotice}
              </p>
            )}

            {/* Index card list */}
            <div className="mt-3 flex-1 overflow-y-auto pr-1 space-y-2 min-h-[220px]">
              {searchResponse.hits.length === 0 ? (
                <div className="py-10 text-center font-book italic text-sm text-[#bfa98a]">
                  Žiadny zväzok nezodpovedá zadanému hľadaniu alebo filtrom.
                </div>
              ) : (
                searchResponse.hits.map((hit) => {
                  const book = hit.book;
                  const isConfirming = confirmDeleteId === book.id;
                  const authorsDisplay = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();
                  const dateDisplay = book.writtenDate
                    ? formatWrittenDateSummary(book.writtenDate)
                    : typeof book.year === 'number'
                      ? String(book.year)
                      : '';
                  const subtitleParts = [authorsDisplay, dateDisplay, book.genre.trim()].filter(Boolean);

                  return (
                    <div
                      key={book.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-sm border border-[#b58d46]/22 bg-[#140e0b] hover:border-[#b58d46]/45 ui-fade"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className="w-2.5 h-11 rounded-xs border border-[#ffffff]/15 shrink-0 mt-0.5"
                          style={{ backgroundColor: book.binding.color }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-book text-base text-[#f4ead7] truncate">
                              {book.title}
                            </h3>
                            {hit.matchLocation && query.trim() && (
                              <span className="px-1.5 py-0.5 rounded-xs bg-[#c99b4f]/18 font-ui text-[10px] text-[#e7c98d]">
                                {hit.matchLocation}
                              </span>
                            )}
                          </div>

                          {subtitleParts.length > 0 && (
                            <p className="font-book italic text-xs text-[#cbb595] truncate">
                              {subtitleParts.join(' · ')}
                            </p>
                          )}

                          <p className="font-ui text-[11px] text-[#9f896c] mt-0.5">
                            {getBookcaseLabel(book.placement.bookcaseId)} · polica {book.placement.shelfIndex + 1} · {READING_STATUS_LABELS[book.readingStatus]}
                            {book.notes.length > 0 ? ` · ${book.notes.length} pozn.` : ''}
                          </p>

                          {hit.snippet && query.trim() && (
                            <p className="font-ui text-[11px] text-[#d9c4a3] mt-1 line-clamp-2">
                              {hit.snippet}
                            </p>
                          )}
                        </div>
                      </div>

                      {isConfirming ? (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0 bg-[#3a1916]/55 border border-[#b8674b]/50 px-2.5 py-1.5 rounded-sm">
                          <span className="font-ui text-[11px] text-[#f4d7cb] mr-1">
                            Odstrániť knihu?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteBook(book.id);
                            }}
                            className="px-2 py-1 rounded-sm bg-[#b85242] hover:bg-[#cc6150] font-ui text-[11px] text-[#fff4f0] cursor-pointer"
                          >
                            Potvrdiť
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-sm font-ui text-[11px] text-[#d7c6ab] hover:bg-[#ffffff]/5 cursor-pointer"
                          >
                            Ponechať
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onLocateBook(book.id)}
                            title="Priblížiť kamerou ku knihe"
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm border border-[#b58d46]/30 hover:bg-[#c99b4f]/15 font-ui text-xs text-[#e8d9bf] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pozrieť</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenBook(book.id)}
                            title="Vytiahnuť a otvoriť na 1. strane"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-[#c99b4f]/40 bg-[#c99b4f]/14 hover:bg-[#c99b4f]/26 font-ui text-xs text-[#f6ebd7] cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Otvoriť</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onReadCalm(book.id, {
                                noteId: hit.matchedNoteId,
                                chapterId: hit.matchedChapterId,
                              })
                            }
                            title="Otvoriť v pokojnom režime čítania"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-[#b58d46]/30 hover:bg-[#ffffff]/5 font-ui text-xs text-[#e8d9bf] cursor-pointer"
                          >
                            <BookText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Čítať</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditBook(book.id)}
                            aria-label={`Upraviť ${book.title}`}
                            className="p-1.5 rounded-sm border border-transparent hover:border-[#b58d46]/30 hover:bg-[#ffffff]/5 text-[#cbb595] hover:text-[#f6ebd7] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(book.id)}
                            aria-label={`Odstrániť ${book.title}`}
                            className="p-1.5 rounded-sm border border-transparent hover:border-[#b8674b]/40 hover:bg-[#b85242]/15 text-[#c79d8f] hover:text-[#f4c6b8] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
