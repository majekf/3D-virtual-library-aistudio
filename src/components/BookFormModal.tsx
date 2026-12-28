import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ChevronDown,
  Feather,
  ImagePlus,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BINDING_ORNAMENT_OPTIONS,
  BOOK_NOTE_KIND_LABELS,
  MUTED_LEATHER_COLORS,
  READING_STATUS_LABELS,
  type BindingMaterial,
  type BindingOrnament,
  type BookChapter,
  type BookNote,
  type BookNoteKind,
  type BookRecord,
  type ProvenanceRecord,
  type ReadingStatus,
} from '../library/bookModel';
import type { BookDraftInput } from '../library/bookOperations';
import {
  formatNormalizedYearRange,
  parseReadEvent,
  parseWrittenDate,
  type ReadEventRecord,
} from '../library/dateParser';
import {
  requestBookLookup,
  requestGenerateCoverBlob,
  requestHelpNote,
  requestSuggestContent,
  type BookLookupResponse,
  type HelpNoteResponse,
  type SuggestContentResponse,
} from '../library/aiClient';
import { extractImageFromClipboard, processCustomCoverFile } from '../library/imageCoverUtils';

export interface BookFormModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  initialBook?: BookRecord | null;
  initialCoverBlob?: Blob | null;
  onClose: () => void;
  onSubmit: (draft: BookDraftInput, coverBlob: Blob | null, removeCover: boolean) => void;
}

const MATERIAL_OPTIONS: ReadonlyArray<{ id: BindingMaterial; label: string }> = [
  { id: 'leather', label: 'Koža' },
  { id: 'cloth', label: 'Plátno' },
  { id: 'parchment', label: 'Pergamen' },
  { id: 'buckram', label: 'Pevné plátno' },
];

const SIZE_PRESETS = [
  { id: 'slim', label: 'Útly zväzok', thickness: 0.022, height: 0.215 },
  { id: 'classic', label: 'Klasický formát', thickness: 0.032, height: 0.245 },
  { id: 'folio', label: 'Hrubší zväzok', thickness: 0.044, height: 0.268 },
] as const;

function guessColorId(book?: BookRecord | null): string {
  if (!book) return MUTED_LEATHER_COLORS[0].id;
  const byHex = MUTED_LEATHER_COLORS.find((c) => c.color.toLowerCase() === book.binding.color.toLowerCase());
  if (byHex) return byHex.id;
  const byPal = MUTED_LEATHER_COLORS.find((c) => c.paletteIndex === book.binding.paletteIndex);
  return byPal?.id ?? MUTED_LEATHER_COLORS[0].id;
}

function guessSizePreset(book?: BookRecord | null): 'slim' | 'classic' | 'folio' {
  if (!book) return 'classic';
  if (book.dimensions.thickness <= 0.026) return 'slim';
  if (book.dimensions.thickness >= 0.039) return 'folio';
  return 'classic';
}

export function BookFormModal({
  open,
  mode,
  initialBook,
  initialCoverBlob,
  onClose,
  onSubmit,
}: BookFormModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Top primary fields
  const [title, setTitle] = useState('');
  const [authorsText, setAuthorsText] = useState('');

  // Accordion 1: Description, flexible written date, metadata & tags
  const [writtenDateRaw, setWrittenDateRaw] = useState('');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [isbn, setIsbn] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [description, setDescription] = useState('');

  // Accordion 2: Reading status, history & binding
  const [readingStatus, setReadingStatus] = useState<ReadingStatus>('wishlist');
  const [rating, setRating] = useState<number>(0);
  const [readHistory, setReadHistory] = useState<ReadEventRecord[]>([]);
  const [newReadDateRaw, setNewReadDateRaw] = useState('');
  const [newReadImpression, setNewReadImpression] = useState('');
  const [colorId, setColorId] = useState<string>(MUTED_LEATHER_COLORS[0].id);
  const [material, setMaterial] = useState<BindingMaterial>('leather');
  const [ornament, setOrnament] = useState<BindingOrnament>('fillets');
  const [sizeId, setSizeId] = useState<'slim' | 'classic' | 'folio'>('classic');

  // Accordion 3: Content & Chapters
  const [contentSummary, setContentSummary] = useState('');
  const [chapters, setChapters] = useState<BookChapter[]>([]);

  // Accordion 4: Independent Notes
  const [notes, setNotes] = useState<BookNote[]>([]);

  // Provenance & Covers
  const [provenance, setProvenance] = useState<Record<string, ProvenanceRecord>>({});
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Human-confirmed AI / Web proposals
  const [aiBusy, setAiBusy] = useState<'lookup' | 'content' | 'note' | 'cover' | null>(null);
  const [lookupProposal, setLookupProposal] = useState<BookLookupResponse | null>(null);
  const [contentProposal, setContentProposal] = useState<SuggestContentResponse | null>(null);
  const [noteProposal, setNoteProposal] = useState<{ noteId: string; res: HelpNoteResponse } | null>(null);
  const [coverProposal, setCoverProposal] = useState<{ blob: Blob; previewUrl: string; notice?: string; source: 'ai' | 'procedural' } | null>(null);

  useEffect(() => {
    if (!open) {
      setLookupProposal(null);
      setContentProposal(null);
      setNoteProposal(null);
      setCoverProposal((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      return;
    }

    setErrorMsg(null);
    setRemoveCover(false);
    setCoverBusy(false);
    setAiBusy(null);
    setLookupProposal(null);
    setContentProposal(null);
    setNoteProposal(null);
    setNewReadDateRaw('');
    setNewReadImpression('');

    if (mode === 'edit' && initialBook) {
      setTitle(initialBook.title);
      setAuthorsText(initialBook.authors?.length ? initialBook.authors.join(', ') : initialBook.author ?? '');
      setWrittenDateRaw(
        initialBook.writtenDate?.raw ??
          (typeof initialBook.year === 'number' ? String(initialBook.year) : ''),
      );
      setGenre(initialBook.genre ?? '');
      setLanguage(initialBook.language ?? '');
      setIsbn(initialBook.isbn ?? '');
      setTagsText((initialBook.tags ?? []).join(', '));
      setDescription(initialBook.description ?? '');
      setReadingStatus(initialBook.readingStatus);
      setRating(initialBook.rating ?? 0);
      setReadHistory(initialBook.readHistory ?? []);
      setColorId(guessColorId(initialBook));
      setMaterial(initialBook.binding.material);
      setOrnament(initialBook.binding.ornament === 'plain' ? 'fillets' : initialBook.binding.ornament);
      setSizeId(guessSizePreset(initialBook));
      setContentSummary(initialBook.content?.summary ?? '');
      setChapters(initialBook.content?.chapters ?? []);
      setNotes(initialBook.notes ?? []);
      setProvenance(initialBook.provenance ?? {});
      setCoverBlob(initialCoverBlob ?? null);
    } else {
      // Strictly minimal empty defaults on Add — never invent year, author, or description!
      setTitle('');
      setAuthorsText('');
      setWrittenDateRaw('');
      setGenre('');
      setLanguage('');
      setIsbn('');
      setTagsText('');
      setDescription('');
      setReadingStatus('wishlist');
      setRating(0);
      setReadHistory([]);
      setColorId(MUTED_LEATHER_COLORS[0].id);
      setMaterial('leather');
      setOrnament('fillets');
      setSizeId('classic');
      setContentSummary('');
      setChapters([]);
      setNotes([]);
      setProvenance({});
      setCoverBlob(null);
    }
  }, [open, mode, initialBook, initialCoverBlob]);

  useEffect(() => {
    if (!coverBlob) {
      setCoverPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverBlob);
    setCoverPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverBlob]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [open, onClose]);

  const activeColor = useMemo(
    () => MUTED_LEATHER_COLORS.find((c) => c.id === colorId) ?? MUTED_LEATHER_COLORS[0],
    [colorId],
  );

  const parsedDatePreview = useMemo(() => {
    const trimmed = writtenDateRaw.trim();
    if (!trimmed) return '';
    const info = parseWrittenDate(trimmed);
    return formatNormalizedYearRange(info);
  }, [writtenDateRaw]);

  const parsedAuthors = useMemo(
    () =>
      authorsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [authorsText],
  );

  const handleImageFile = async (file: File | Blob) => {
    setErrorMsg(null);
    setCoverBusy(true);
    try {
      const processed = await processCustomCoverFile(file);
      setCoverBlob(processed);
      setRemoveCover(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nepodarilo sa spracovať obálku.');
    } finally {
      setCoverBusy(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleImageFile(file);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const img = extractImageFromClipboard(e.clipboardData);
    if (img) {
      e.preventDefault();
      void handleImageFile(img);
    }
  };

  // Subtle feather AI helper actions (all wait for explicit human confirmation!)
  const handleLookupMetadata = async () => {
    if (!title.trim() && !isbn.trim()) {
      setErrorMsg('Najprv zadaj aspoň názov knihy alebo ISBN pre pomoc s údajmi.');
      return;
    }
    setErrorMsg(null);
    setAiBusy('lookup');
    try {
      const res = await requestBookLookup({
        title: title.trim() || isbn.trim(),
        authors: parsedAuthors,
        isbn: isbn.trim() || undefined,
      });
      setLookupProposal(res);
    } finally {
      setAiBusy(null);
    }
  };

  const handleAcceptLookup = () => {
    if (!lookupProposal) return;
    const p = lookupProposal.proposal;
    const nowIso = new Date().toISOString();
    const provSource = lookupProposal.source === 'open-library' ? 'open-library' : lookupProposal.source === 'ai' ? 'ai' : 'human';
    const nextProv = { ...provenance };

    if (p.authors && p.authors.length > 0) {
      setAuthorsText(p.authors.join(', '));
      nextProv.authors = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.writtenDateRaw) {
      setWrittenDateRaw(p.writtenDateRaw);
      nextProv.writtenDate = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.genre) {
      setGenre(p.genre);
      nextProv.genre = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.language) {
      setLanguage(p.language);
      nextProv.language = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.isbn) {
      setIsbn(p.isbn);
      nextProv.isbn = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.description) {
      setDescription(p.description);
      nextProv.description = { source: provSource, sourceUrl: lookupProposal.sourceUrl, model: lookupProposal.model, updatedAt: nowIso };
    }
    if (p.tags && p.tags.length > 0) {
      const merged = Array.from(new Set([...tagsText.split(',').map((t) => t.trim()).filter(Boolean), ...p.tags]));
      setTagsText(merged.join(', '));
    }
    setProvenance(nextProv);
    setLookupProposal(null);
  };

  const handleSuggestContent = async () => {
    if (!title.trim()) {
      setErrorMsg('Najprv zadaj názov knihy pre návrh osnovy.');
      return;
    }
    setErrorMsg(null);
    setAiBusy('content');
    try {
      const res = await requestSuggestContent({
        title: title.trim(),
        authors: parsedAuthors,
        description: description.trim() || undefined,
        genre: genre.trim() || undefined,
      });
      setContentProposal(res);
    } finally {
      setAiBusy(null);
    }
  };

  const handleAcceptContent = () => {
    if (!contentProposal) return;
    if (contentProposal.summary.trim()) setContentSummary(contentProposal.summary.trim());
    const nextChapters: BookChapter[] = contentProposal.chapters.map((ch, idx) => ({
      id: `ch-${Date.now().toString(36)}-${idx + 1}`,
      title: ch.title.trim(),
      text: ch.text.trim(),
    }));
    setChapters((prev) => [...prev, ...nextChapters]);
    setProvenance((prev) => ({
      ...prev,
      content: {
        source: contentProposal.source === 'ai' ? 'ai' : 'human',
        model: contentProposal.model,
        updatedAt: new Date().toISOString(),
      },
    }));
    setContentProposal(null);
  };

  const handleGenerateCover = async () => {
    if (!title.trim()) {
      setErrorMsg('Najprv zadaj názov knihy pre vytvorenie obálky.');
      return;
    }
    setErrorMsg(null);
    setAiBusy('cover');
    try {
      const res = await requestGenerateCoverBlob({
        title: title.trim(),
        author: parsedAuthors.join(', '),
        genre: genre.trim(),
        baseColor: activeColor.color,
        accentColor: activeColor.accentColor,
      });
      const url = URL.createObjectURL(res.blob);
      setCoverProposal((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return { blob: res.blob, previewUrl: url, notice: res.notice, source: res.source };
      });
    } finally {
      setAiBusy(null);
    }
  };

  const handleAddChapter = () => {
    setChapters((prev) => [
      ...prev,
      { id: `ch-${Date.now().toString(36)}-${prev.length + 1}`, title: '', text: '' },
    ]);
  };

  const handleAddNote = () => {
    const nowIso = new Date().toISOString();
    setNotes((prev) => [
      ...prev,
      {
        id: `note-${Date.now().toString(36)}-${prev.length + 1}`,
        title: '',
        text: '',
        location: '',
        tags: [],
        kind: 'thought',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]);
  };

  const handlePolishSingleNote = async (n: BookNote) => {
    if (!n.text.trim()) return;
    setAiBusy('note');
    try {
      const res = await requestHelpNote({
        bookTitle: title.trim() || 'Kniha',
        noteTitle: n.title?.trim() || undefined,
        noteText: n.text,
        noteKind: n.kind,
      });
      setNoteProposal({ noteId: n.id, res });
    } finally {
      setAiBusy(null);
    }
  };

  const handleAddReadHistory = () => {
    const parsed = parseReadEvent(newReadDateRaw);
    if (!parsed) return;
    setReadHistory((prev) => [
      ...prev,
      {
        ...parsed,
        ...(newReadImpression.trim() ? { impression: newReadImpression.trim() } : {}),
      },
    ]);
    if (readingStatus === 'wishlist' || readingStatus === 'reading') {
      setReadingStatus('read');
    }
    setNewReadDateRaw('');
    setNewReadImpression('');
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Názov knihy je povinný.');
      return;
    }

    const size = SIZE_PRESETS.find((s) => s.id === sizeId) ?? SIZE_PRESETS[1];
    const cleanTags = Array.from(
      new Set(
        tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    );
    const cleanChapters = chapters
      .map((c) => ({ ...c, title: c.title.trim(), text: c.text.trim() }))
      .filter((c) => c.title || c.text);
    const nowIso = new Date().toISOString();
    const cleanNotes = notes
      .map((n) => ({
        ...n,
        title: n.title?.trim() || undefined,
        location: n.location?.trim() || undefined,
        text: n.text.trim(),
        updatedAt: nowIso,
      }))
      .filter((n) => n.text.length > 0);

    onSubmit(
      {
        title: cleanTitle,
        authors: parsedAuthors,
        writtenDateRaw: writtenDateRaw.trim(),
        genre: genre.trim(),
        language: language.trim(),
        isbn: isbn.trim() || undefined,
        rating: rating > 0 ? rating : undefined,
        tags: cleanTags,
        readingStatus,
        readHistory,
        description: description.trim(),
        content:
          contentSummary.trim() || cleanChapters.length > 0
            ? { summary: contentSummary.trim() || undefined, chapters: cleanChapters }
            : undefined,
        notes: cleanNotes,
        provenance,
        colorId,
        material,
        ornament,
        thickness: size.thickness,
        height: size.height,
        hasCustomCover: Boolean(coverBlob) && !removeCover,
      },
      coverBlob,
      removeCover,
    );
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'add' ? 'Pridať novú knihu' : 'Upraviť údaje knihy'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090705]/78 px-3 py-4 overflow-y-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      onPaste={handlePaste}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto px-5 sm:px-6 py-5 rounded-sm border border-[#b58d46]/40 shadow-2xl text-[#eadec7]"
        style={{ backgroundColor: 'rgba(18, 13, 10, 0.98)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#b58d46]/25">
          <h2 className="font-book text-xl sm:text-2xl text-[#f4ead7]">
            {mode === 'add' ? 'Nový zväzok do čitárne' : 'Upraviť údaje zväzku'}
          </h2>
          <button
            type="button"
            aria-label="Zavrieť formulár knihy"
            onClick={onClose}
            className="p-1.5 text-[#b8a182] hover:text-[#f5ebd9] cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-[1fr_240px] gap-6">
          <div className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2 rounded-sm border border-[#b8674b]/60 bg-[#4a1f1c]/45 font-ui text-xs text-[#f6d9cd]"
              >
                {errorMsg}
              </div>
            )}

            {/* Minimal clean top section: ONLY Title, Authors, and subtle AI help trigger */}
            <div className="space-y-3">
              <div className="flex items-end justify-between gap-2">
                <div className="flex-1">
                  <label htmlFor="book-title-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                    Názov knihy <span className="text-[#d9a657]">*</span>
                  </label>
                  <input
                    id="book-title-input"
                    type="text"
                    autoFocus
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Napr. Korene ticha"
                    className="w-full px-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/35 text-sm font-book text-[#f5ead6] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={() => void handleLookupMetadata()}
                  title="Vyhľadať údaje o knihe a nechať ich potvrdiť"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm border border-[#b58d46]/35 bg-[#c99b4f]/12 hover:bg-[#c99b4f]/24 font-ui text-xs text-[#e8d1a1] cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Feather className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{aiBusy === 'lookup' ? 'Hľadám...' : 'Pomoc s údajmi'}</span>
                </button>
              </div>

              <div>
                <label htmlFor="book-author-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                  Autori <span className="text-[#8d7960]">(voliteľné, viac autorov oddeľ čiarkou)</span>
                </label>
                <input
                  id="book-author-input"
                  type="text"
                  value={authorsText}
                  onChange={(e) => setAuthorsText(e.target.value)}
                  placeholder="Napr. Margita Figuli"
                  className="w-full px-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-sm font-book text-[#f2e6d1] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                />
              </div>
            </div>

            {/* Human confirmation banner for lookup metadata proposal */}
            {lookupProposal && (
              <div className="p-3.5 rounded-sm border border-[#d4a85a]/55 bg-[#20160f] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-ui text-xs text-[#e8c682] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Návrh údajov ({lookupProposal.source === 'open-library' ? 'Open Library' : lookupProposal.source === 'ai' ? 'AI pomoc' : 'lokálny návrh'})
                    </span>
                  </span>
                </div>
                {lookupProposal.notice && (
                  <p className="font-ui text-[11px] text-[#cbb595]">{lookupProposal.notice}</p>
                )}
                <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 font-ui text-xs">
                  {lookupProposal.proposal.authors?.length ? (
                    <>
                      <dt className="text-[#9e896e]">Autori:</dt>
                      <dd className="text-[#f4ead7]">{lookupProposal.proposal.authors.join(', ')}</dd>
                    </>
                  ) : null}
                  {lookupProposal.proposal.writtenDateRaw ? (
                    <>
                      <dt className="text-[#9e896e]">Doba napísania:</dt>
                      <dd className="text-[#f4ead7]">{lookupProposal.proposal.writtenDateRaw}</dd>
                    </>
                  ) : null}
                  {lookupProposal.proposal.genre ? (
                    <>
                      <dt className="text-[#9e896e]">Žáner:</dt>
                      <dd className="text-[#f4ead7]">{lookupProposal.proposal.genre}</dd>
                    </>
                  ) : null}
                  {lookupProposal.proposal.language ? (
                    <>
                      <dt className="text-[#9e896e]">Jazyk:</dt>
                      <dd className="text-[#f4ead7]">{lookupProposal.proposal.language}</dd>
                    </>
                  ) : null}
                  {lookupProposal.proposal.isbn ? (
                    <>
                      <dt className="text-[#9e896e]">ISBN:</dt>
                      <dd className="text-[#f4ead7]">{lookupProposal.proposal.isbn}</dd>
                    </>
                  ) : null}
                  {lookupProposal.proposal.description ? (
                    <>
                      <dt className="text-[#9e896e]">Popis:</dt>
                      <dd className="text-[#e7d8be] line-clamp-3">{lookupProposal.proposal.description}</dd>
                    </>
                  ) : null}
                </dl>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAcceptLookup}
                    className="px-3 py-1 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
                  >
                    Prijať návrh
                  </button>
                  <button
                    type="button"
                    onClick={() => setLookupProposal(null)}
                    className="px-2.5 py-1 rounded-sm font-ui text-xs text-[#cbb595] hover:text-[#f5ebd9] cursor-pointer"
                  >
                    Zahodiť
                  </button>
                </div>
              </div>
            )}

            {/* Accordion 1: Description & flexible date */}
            <details open className="rounded-sm border border-[#b58d46]/25 bg-[#140e0b] px-3.5 py-2.5 group">
              <summary className="flex items-center justify-between cursor-pointer list-none font-book text-base text-[#f1e4ce]">
                <span>Popis, doba napísania a štítky</span>
                <ChevronDown className="w-4 h-4 text-[#b58d46] group-open:rotate-180 transition-transform" aria-hidden="true" />
              </summary>

              <div className="mt-3 space-y-3 pt-2 border-t border-[#b58d46]/15">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="book-written-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                      Kedy vzniklo / vydané
                    </label>
                    <input
                      id="book-written-input"
                      type="text"
                      value={writtenDateRaw}
                      onChange={(e) => setWrittenDateRaw(e.target.value)}
                      placeholder="Napr. 1866, okolo 1600, 8. stor. pred Kr."
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                    />
                    {parsedDatePreview && (
                      <p className="font-ui text-[10px] text-[#c7ab76] mt-1">
                        Rozpoznané obdobie: {parsedDatePreview}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="book-tags-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                      Štítky <span className="text-[#8d7960]">(oddelené čiarkou)</span>
                    </label>
                    <input
                      id="book-tags-input"
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="Napr. klasika, jeseň, obľúbené"
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="book-genre-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                      Žáner
                    </label>
                    <input
                      id="book-genre-input"
                      type="text"
                      value={genre}
                      onChange={(e) => setGenre(e.target.value)}
                      placeholder="Napr. Román"
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="book-lang-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                      Jazyk
                    </label>
                    <input
                      id="book-lang-input"
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="Napr. Slovenčina"
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="book-isbn-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                      ISBN
                    </label>
                    <input
                      id="book-isbn-input"
                      type="text"
                      value={isbn}
                      onChange={(e) => setIsbn(e.target.value)}
                      placeholder="Voliteľné"
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="book-desc-input" className="block font-ui text-xs text-[#cbb595] mb-1">
                    Popis na úvodnú stranu
                  </label>
                  <textarea
                    id="book-desc-input"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Krátke zhrnutie knihy..."
                    className="w-full px-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-sm font-book text-[#efe3cd] placeholder:text-[#7c6a54] focus:border-[#d4a85a] focus:outline-none"
                  />
                </div>
              </div>
            </details>

            {/* Accordion 2: Reading status, history & binding */}
            <details className="rounded-sm border border-[#b58d46]/25 bg-[#140e0b] px-3.5 py-2.5 group">
              <summary className="flex items-center justify-between cursor-pointer list-none font-book text-base text-[#f1e4ce]">
                <span>Stav čítania, história a väzba</span>
                <ChevronDown className="w-4 h-4 text-[#b58d46] group-open:rotate-180 transition-transform" aria-hidden="true" />
              </summary>

              <div className="mt-3 space-y-3 pt-2 border-t border-[#b58d46]/15">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="book-status-select" className="block font-ui text-xs text-[#cbb595] mb-1">
                      Stav čítania
                    </label>
                    <select
                      id="book-status-select"
                      value={readingStatus}
                      onChange={(e) => setReadingStatus(e.target.value as ReadingStatus)}
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                    >
                      {(Object.keys(READING_STATUS_LABELS) as ReadingStatus[]).map((st) => (
                        <option key={st} value={st} className="bg-[#120d0a] text-[#efe3cd]">
                          {READING_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="block font-ui text-xs text-[#cbb595] mb-1">Hodnotenie</span>
                    <div className="flex items-center gap-1 pt-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating((prev) => (prev === star ? 0 : star))}
                          aria-label={`${star} z 5 hviezdičiek`}
                          className={`px-2 py-1 rounded-sm border text-xs cursor-pointer ${
                            rating >= star
                              ? 'border-[#d4a85a] bg-[#c99b4f]/25 text-[#f7dfb0]'
                              : 'border-[#b58d46]/20 text-[#7d6b54]'
                          }`}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Reading history */}
                <div className="space-y-2 pt-2 border-t border-[#b58d46]/15">
                  <span className="block font-ui text-xs text-[#cbb595]">História čítania (kedy si knihu čítal)</span>
                  {readHistory.length > 0 && (
                    <ul className="space-y-1">
                      {readHistory.map((ev) => (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-sm bg-[#0f0b08] border border-[#b58d46]/20 text-xs font-ui"
                        >
                          <span className="text-[#eadec7]">
                            {ev.raw}
                            {ev.impression ? ` — ${ev.impression}` : ''}
                          </span>
                          <button
                            type="button"
                            aria-label="Odstrániť záznam čítania"
                            onClick={() => setReadHistory((prev) => prev.filter((x) => x.id !== ev.id))}
                            className="text-[#c79d8f] hover:text-[#f4c6b8] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newReadDateRaw}
                      onChange={(e) => setNewReadDateRaw(e.target.value)}
                      placeholder="Napr. 14.10.2026, október 2026, 2024"
                      aria-label="Dátum dočítania"
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
                    />
                    <input
                      type="text"
                      value={newReadImpression}
                      onChange={(e) => setNewReadImpression(e.target.value)}
                      placeholder="Krátky dojem (voliteľné)"
                      aria-label="Dojem z čítania"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
                    />
                    <button
                      type="button"
                      onClick={handleAddReadHistory}
                      className="px-2.5 py-1.5 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-xs text-[#f3e6cf] cursor-pointer"
                    >
                      Pridať dátum
                    </button>
                  </div>
                </div>

                {/* Binding appearance */}
                <div className="pt-2 border-t border-[#b58d46]/15 space-y-2.5">
                  <div>
                    <span className="block font-ui text-xs text-[#cbb595] mb-1.5">Farba väzby</span>
                    <div className="flex flex-wrap gap-1.5">
                      {MUTED_LEATHER_COLORS.map((c) => {
                        const selected = c.id === colorId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setColorId(c.id);
                              setMaterial(c.defaultMaterial);
                            }}
                            aria-pressed={selected}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-sm font-ui text-[11px] border cursor-pointer ${
                              selected
                                ? 'border-[#e0b86d] bg-[#c99b4f]/20 text-[#f8eedb]'
                                : 'border-[#b58d46]/25 bg-[#0f0b08] text-[#cbb595]'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-xs border border-[#ffffff]/25 shrink-0"
                              style={{ backgroundColor: c.color }}
                            />
                            <span>{c.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={material}
                      aria-label="Materiál väzby"
                      onChange={(e) => setMaterial(e.target.value as BindingMaterial)}
                      className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                    >
                      {MATERIAL_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id} className="bg-[#120d0a]">
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={ornament}
                      aria-label="Zdobenie obálky"
                      onChange={(e) => setOrnament(e.target.value as BindingOrnament)}
                      className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                    >
                      {BINDING_ORNAMENT_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id} className="bg-[#120d0a]">
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={sizeId}
                      aria-label="Formát zväzku"
                      onChange={(e) => setSizeId(e.target.value as 'slim' | 'classic' | 'folio')}
                      className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
                    >
                      {SIZE_PRESETS.map((s) => (
                        <option key={s.id} value={s.id} className="bg-[#120d0a]">
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </details>

            {/* Accordion 3: Content & Chapters */}
            <details className="rounded-sm border border-[#b58d46]/25 bg-[#140e0b] px-3.5 py-2.5 group">
              <summary className="flex items-center justify-between cursor-pointer list-none font-book text-base text-[#f1e4ce]">
                <span>Obsah a kapitoly ({chapters.length})</span>
                <ChevronDown className="w-4 h-4 text-[#b58d46] group-open:rotate-180 transition-transform" aria-hidden="true" />
              </summary>

              <div className="mt-3 space-y-3 pt-2 border-t border-[#b58d46]/15">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="book-summary-input" className="font-ui text-xs text-[#cbb595]">
                    Zhrnutie obsahu knihy
                  </label>
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => void handleSuggestContent()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-[11px] text-[#e6cf9f] cursor-pointer disabled:opacity-50"
                  >
                    <Feather className="w-3 h-3" aria-hidden="true" />
                    <span>{aiBusy === 'content' ? 'Navrhujem...' : 'Navrhnúť obsah'}</span>
                  </button>
                </div>

                <textarea
                  id="book-summary-input"
                  rows={2}
                  value={contentSummary}
                  onChange={(e) => setContentSummary(e.target.value)}
                  placeholder="Dejová línia alebo hlavná kostra diela..."
                  className="w-full px-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
                />

                {contentProposal && (
                  <div className="p-3 rounded-sm border border-[#d4a85a]/50 bg-[#20160f] space-y-2">
                    <p className="font-ui text-xs text-[#e8c682] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Návrh obsahu ({contentProposal.source === 'ai' ? 'AI pomoc' : 'lokálny náčrt'})</span>
                    </p>
                    <p className="font-book text-sm text-[#f4ead7]">{contentProposal.summary}</p>
                    <ul className="space-y-1 text-xs font-ui text-[#d6c2a5]">
                      {contentProposal.chapters.map((c, idx) => (
                        <li key={idx}>
                          • <strong>{c.title}:</strong> {c.text}
                        </li>
                      ))}
                    </ul>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAcceptContent}
                        className="px-3 py-1 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
                      >
                        Prijať návrh
                      </button>
                      <button
                        type="button"
                        onClick={() => setContentProposal(null)}
                        className="px-2.5 py-1 rounded-sm font-ui text-xs text-[#cbb595] cursor-pointer"
                      >
                        Zahodiť
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  {chapters.map((ch, idx) => (
                    <div key={ch.id} className="p-2.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/25 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={ch.title}
                          onChange={(e) =>
                            setChapters((prev) => prev.map((x) => (x.id === ch.id ? { ...x, title: e.target.value } : x)))
                          }
                          placeholder={`Názov kapitoly ${idx + 1}`}
                          aria-label={`Názov kapitoly ${idx + 1}`}
                          className="flex-1 px-2.5 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-book text-[#f4ead7]"
                        />
                        <button
                          type="button"
                          aria-label="Odstrániť kapitolu"
                          onClick={() => setChapters((prev) => prev.filter((x) => x.id !== ch.id))}
                          className="p-1 text-[#c79d8f] hover:text-[#f4c6b8] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={ch.text}
                        onChange={(e) =>
                          setChapters((prev) => prev.map((x) => (x.id === ch.id ? { ...x, text: e.target.value } : x)))
                        }
                        placeholder="Poznámka alebo obsah kapitoly..."
                        aria-label={`Obsah kapitoly ${idx + 1}`}
                        className="w-full px-2.5 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#eadec7]"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={handleAddChapter}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-xs text-[#f3e6cf] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pridať kapitolu</span>
                  </button>
                </div>
              </div>
            </details>

            {/* Accordion 4: Independent Notes */}
            <details className="rounded-sm border border-[#b58d46]/25 bg-[#140e0b] px-3.5 py-2.5 group">
              <summary className="flex items-center justify-between cursor-pointer list-none font-book text-base text-[#f1e4ce]">
                <span>Poznámky ({notes.length})</span>
                <ChevronDown className="w-4 h-4 text-[#b58d46] group-open:rotate-180 transition-transform" aria-hidden="true" />
              </summary>

              <div className="mt-3 space-y-2.5 pt-2 border-t border-[#b58d46]/15">
                {notes.map((n, idx) => (
                  <div key={n.id} className="p-2.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/25 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={n.kind}
                        aria-label={`Druh poznámky ${idx + 1}`}
                        onChange={(e) =>
                          setNotes((prev) =>
                            prev.map((x) => (x.id === n.id ? { ...x, kind: e.target.value as BookNoteKind } : x)),
                          )
                        }
                        className="px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-[11px] font-ui text-[#efe3cd]"
                      >
                        {(Object.keys(BOOK_NOTE_KIND_LABELS) as BookNoteKind[]).map((k) => (
                          <option key={k} value={k} className="bg-[#120d0a]">
                            {BOOK_NOTE_KIND_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={n.title ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, title: e.target.value } : x)))
                        }
                        placeholder="Nadpis poznámky"
                        aria-label={`Nadpis poznámky ${idx + 1}`}
                        className="flex-1 min-w-[120px] px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#f4ead7]"
                      />
                      <input
                        type="text"
                        value={n.location ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, location: e.target.value } : x)))
                        }
                        placeholder="Miesto (napr. s. 42)"
                        aria-label={`Miesto poznámky ${idx + 1}`}
                        className="w-28 px-2 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#f4ead7]"
                      />
                      <button
                        type="button"
                        disabled={aiBusy !== null || !n.text.trim()}
                        onClick={() => void handlePolishSingleNote(n)}
                        title="Pomôcť s poznámkou"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-[#b58d46]/30 hover:bg-[#c99b4f]/15 text-[11px] font-ui text-[#e6cf9f] cursor-pointer disabled:opacity-45"
                      >
                        <Feather className="w-3 h-3" />
                        <span>Učesať</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Odstrániť poznámku ${idx + 1}`}
                        onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))}
                        className="p-1 text-[#c79d8f] hover:text-[#f4c6b8] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      value={n.text}
                      onChange={(e) =>
                        setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, text: e.target.value } : x)))
                      }
                      placeholder="Text poznámky..."
                      aria-label={`Text poznámky ${idx + 1}`}
                      className="w-full px-2.5 py-1.5 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-xs font-ui text-[#eadec7]"
                    />

                    <input
                      type="text"
                      value={n.tags.join(', ')}
                      onChange={(e) => {
                        const tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean);
                        setNotes((prev) => prev.map((x) => (x.id === n.id ? { ...x, tags } : x)));
                      }}
                      placeholder="Štítky poznámky oddelené čiarkou"
                      aria-label={`Štítky poznámky ${idx + 1}`}
                      className="w-full px-2.5 py-1 rounded-sm bg-[#16100c] border border-[#b58d46]/25 text-[11px] font-ui text-[#cbb595]"
                    />

                    {noteProposal?.noteId === n.id && (
                      <div className="p-2.5 rounded-sm border border-[#d4a85a]/50 bg-[#20160f] space-y-1.5">
                        <p className="font-ui text-[11px] text-[#e8c682]">
                          Návrh úpravy poznámky:
                        </p>
                        <p className="font-book text-xs text-[#f4ead7]">{noteProposal.res.cleanedText}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const res = noteProposal.res;
                              setNotes((prev) =>
                                prev.map((x) =>
                                  x.id === n.id
                                    ? {
                                        ...x,
                                        title: res.cleanedTitle ?? x.title,
                                        text: res.cleanedText,
                                        kind: res.suggestedKind,
                                        tags: Array.from(new Set([...x.tags, ...res.suggestedTags])),
                                      }
                                    : x,
                                ),
                              );
                              setNoteProposal(null);
                            }}
                            className="px-2.5 py-1 rounded-sm bg-[#d4a85a] font-ui text-[11px] text-[#18100a] cursor-pointer"
                          >
                            Prijať
                          </button>
                          <button
                            type="button"
                            onClick={() => setNoteProposal(null)}
                            className="px-2 py-1 font-ui text-[11px] text-[#cbb595] cursor-pointer"
                          >
                            Zahodiť
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleAddNote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-xs text-[#f3e6cf] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pridať poznámku</span>
                </button>
              </div>
            </details>
          </div>

          {/* Right column: live spine & front cover preview + upload + AI cover generation */}
          <div className="flex flex-col justify-between gap-4">
            <div>
              <p className="font-ui text-xs text-[#cbb595] mb-2">Náhľad väzby a chrbta</p>
              <div className="flex items-end justify-center gap-3 p-4 rounded-sm border border-[#b58d46]/25 bg-[#0b0806]">
                <div
                  className="w-8 h-44 rounded-xs border border-[#ffffff]/15 flex flex-col items-center justify-between py-2 px-1 shadow-inner relative overflow-hidden"
                  style={{ backgroundColor: activeColor.color }}
                >
                  <div className="w-full h-px opacity-75" style={{ backgroundColor: activeColor.accentColor }} />
                  <span
                    className="font-book text-[9px] tracking-wide truncate max-w-[120px] -rotate-90 origin-center whitespace-nowrap"
                    style={{ color: activeColor.textColor }}
                  >
                    {title.trim() || 'Názov knihy'}
                  </span>
                  <div className="w-full h-px opacity-75" style={{ backgroundColor: activeColor.accentColor }} />
                </div>

                <div
                  className="w-32 h-44 rounded-xs border shadow-xl relative overflow-hidden flex flex-col items-center justify-between p-3 text-center"
                  style={{
                    backgroundColor: activeColor.color,
                    borderColor: activeColor.accentColor,
                  }}
                >
                  {coverPreviewUrl && !removeCover ? (
                    <img
                      src={coverPreviewUrl}
                      alt="Náhľad vlastnej obálky"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <div
                        className="w-full h-full absolute inset-1.5 border pointer-events-none opacity-65"
                        style={{ borderColor: activeColor.accentColor }}
                      />
                      <span className="font-ui text-[8px] uppercase tracking-widest opacity-80 relative z-10" style={{ color: activeColor.accentColor }}>
                        {BINDING_ORNAMENT_OPTIONS.find((o) => o.id === ornament)?.label}
                      </span>
                      <div className="relative z-10 px-1">
                        <p className="font-book text-xs leading-tight line-clamp-3" style={{ color: activeColor.textColor }}>
                          {title.trim() || 'Nová kniha'}
                        </p>
                        {authorsText.trim() && (
                          <p className="font-book italic text-[10px] mt-1 opacity-85 line-clamp-1" style={{ color: activeColor.textColor }}>
                            {authorsText.trim()}
                          </p>
                        )}
                      </div>
                      <span className="font-ui text-[9px] opacity-75 relative z-10" style={{ color: activeColor.accentColor }}>
                        {writtenDateRaw.trim()}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Cover upload + AI generator */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`mt-3 p-3 rounded-sm border border-dashed text-center ui-fade ${
                  dragActive
                    ? 'border-[#e0b86d] bg-[#c99b4f]/15'
                    : 'border-[#b58d46]/35 bg-[#0f0b08]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageFile(f);
                    e.target.value = '';
                  }}
                />
                <p className="font-ui text-[11px] text-[#cbb595] leading-snug">
                  {coverBusy
                    ? 'Spracúvam obrázok obálky...'
                    : 'Obálka: vyber súbor, pretiahni sem obrázok, stlač Ctrl+V alebo vytvor návrh.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-[#b58d46]/40 bg-[#c99b4f]/15 hover:bg-[#c99b4f]/28 font-ui text-[11px] text-[#f3e6cf] cursor-pointer"
                  >
                    {coverPreviewUrl ? <Upload className="w-3 h-3" /> : <ImagePlus className="w-3 h-3" />}
                    <span>{coverPreviewUrl ? 'Zmeniť' : 'Vybrať obrázok'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => void handleGenerateCover()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-[11px] text-[#e6cf9f] cursor-pointer disabled:opacity-45"
                  >
                    <Feather className="w-3 h-3" />
                    <span>{aiBusy === 'cover' ? 'Tvorím...' : 'Vygenerovať obálku'}</span>
                  </button>
                  {coverPreviewUrl && !removeCover && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverBlob(null);
                        setRemoveCover(true);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-[#b8674b]/40 text-[#e4b3a2] hover:bg-[#b8674b]/20 font-ui text-[11px] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Odstrániť</span>
                    </button>
                  )}
                </div>

                {coverProposal && (
                  <div className="mt-3 p-2.5 rounded-sm border border-[#d4a85a]/50 bg-[#20160f] space-y-2 text-left">
                    <p className="font-ui text-[11px] text-[#e8c682]">{coverProposal.notice}</p>
                    <img
                      src={coverProposal.previewUrl}
                      alt="Navrhnutá obálka"
                      className="w-24 h-32 mx-auto object-cover rounded-xs border border-[#b58d46]/40"
                    />
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCoverBlob(coverProposal.blob);
                          setRemoveCover(false);
                          setProvenance((prev) => ({
                            ...prev,
                            cover: {
                              source: coverProposal.source === 'ai' ? 'ai' : 'human',
                              updatedAt: new Date().toISOString(),
                            },
                          }));
                          URL.revokeObjectURL(coverProposal.previewUrl);
                          setCoverProposal(null);
                        }}
                        className="px-2.5 py-1 rounded-sm bg-[#d4a85a] font-ui text-[11px] text-[#18100a] cursor-pointer"
                      >
                        Použiť obálku
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(coverProposal.previewUrl);
                          setCoverProposal(null);
                        }}
                        className="px-2 py-1 font-ui text-[11px] text-[#cbb595] cursor-pointer"
                      >
                        Zahodiť
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#b58d46]/20">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-sm font-ui text-xs text-[#c7b396] hover:text-[#f6ebd7] hover:bg-[#ffffff]/5 cursor-pointer"
              >
                Zrušiť
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-sm font-ui text-xs font-medium text-[#18100a] bg-[#d4a85a] hover:bg-[#e3ba70] cursor-pointer ui-fade"
              >
                {mode === 'add' ? 'Pridať do knižnice' : 'Uložiť zmeny'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
