import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Feather, Pencil, Plus, Sparkles, X } from 'lucide-react';
import {
  BOOK_NOTE_KIND_LABELS,
  type BookNoteKind,
  type BookRecord,
} from '../library/bookModel';
import { buildBookPages } from '../library/bookPages';
import { requestHelpNote, type HelpNoteResponse } from '../library/aiClient';

export interface CalmReaderModalProps {
  open: boolean;
  book: BookRecord | null;
  highlightNoteId?: string;
  highlightChapterId?: string;
  initialOpenQuickNote?: boolean;
  onClose: () => void;
  onOpen3D: (bookId: string) => void;
  onEditBook: (bookId: string) => void;
  onAddQuickNote: (
    bookId: string,
    note: {
      title?: string;
      text: string;
      location?: string;
      tags?: string[];
      kind?: BookNoteKind;
    },
  ) => void;
}

export function CalmReaderModal({
  open,
  book,
  highlightNoteId,
  highlightChapterId,
  initialOpenQuickNote = false,
  onClose,
  onOpen3D,
  onEditBook,
  onAddQuickNote,
}: CalmReaderModalProps) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteKind, setNoteKind] = useState<BookNoteKind>('thought');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteLocation, setNoteLocation] = useState('');
  const [noteTagsText, setNoteTagsText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteProposal, setNoteProposal] = useState<HelpNoteResponse | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setNoteOpen(false);
      setNoteProposal(null);
      setNoteError(null);
      return;
    }
    setNoteOpen(initialOpenQuickNote);
    setNoteProposal(null);
    setNoteError(null);
  }, [open, book?.id, initialOpenQuickNote]);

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

  useEffect(() => {
    if (!open) return;
    const targetId = highlightNoteId
      ? `reader-note-${highlightNoteId}`
      : highlightChapterId
        ? `reader-chapter-${highlightChapterId}`
        : null;
    if (!targetId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [open, highlightNoteId, highlightChapterId, book?.id]);

  const pages = useMemo(() => (book ? buildBookPages(book) : null), [book]);

  if (!open || !book || !pages) return null;

  const authorsDisplay = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();

  const handlePolishNote = async () => {
    if (!noteText.trim()) return;
    setNoteBusy(true);
    setNoteProposal(null);
    try {
      const res = await requestHelpNote({
        bookTitle: book.title,
        noteTitle: noteTitle.trim() || undefined,
        noteText: noteText.trim(),
        noteKind,
      });
      setNoteProposal(res);
    } finally {
      setNoteBusy(false);
    }
  };

  const handleSaveQuickNote = () => {
    const clean = noteText.trim();
    if (!clean) {
      setNoteError('Napíš najprv text poznámky.');
      return;
    }
    const tags = noteTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    onAddQuickNote(book.id, {
      title: noteTitle.trim() || undefined,
      text: clean,
      location: noteLocation.trim() || undefined,
      tags,
      kind: noteKind,
    });
    setNoteTitle('');
    setNoteLocation('');
    setNoteTagsText('');
    setNoteText('');
    setNoteProposal(null);
    setNoteError(null);
    setNoteOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pokojný režim čítania: ${book.title}`}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090705]/90 px-3 py-4 sm:py-6"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-sm border border-[#b58d46]/45 shadow-2xl overflow-hidden bg-[#15100c]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Quiet wooden reading header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b border-[#b58d46]/25 bg-[#120d0a]">
          <div className="min-w-0">
            <p className="font-ui text-[10px] uppercase tracking-[0.16em] text-[#b89251]">
              Pokojný režim čítania
            </p>
            <h2 className="font-book text-lg sm:text-xl text-[#f4ead7] truncate">
              {book.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNoteOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-[#c99b4f]/20 hover:bg-[#c99b4f]/32 border border-[#c99b4f]/45 font-ui text-xs text-[#f6ebd7] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Poznámka</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpen3D(book.id);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm border border-[#b58d46]/30 hover:bg-[#ffffff]/5 font-ui text-xs text-[#e0cfb2] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">V 3D knihe</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditBook(book.id);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-[#b58d46]/30 hover:bg-[#ffffff]/5 font-ui text-xs text-[#cbb595] hover:text-[#f6ebd7] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Upraviť</span>
            </button>
            <button
              type="button"
              aria-label="Zavrieť pokojné čítanie"
              onClick={onClose}
              className="p-1.5 text-[#b8a182] hover:text-[#f5ebd9] cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline quick note drawer */}
        {noteOpen && (
          <div className="px-4 sm:px-6 py-4 border-b border-[#b58d46]/30 bg-[#1a130e] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-book text-base text-[#f4ead7]">Pridať poznámku k dielu</span>
              <button
                type="button"
                disabled={noteBusy || !noteText.trim()}
                onClick={() => void handlePolishNote()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-[11px] text-[#e6cf9f] disabled:opacity-45 cursor-pointer"
              >
                <Feather className="w-3 h-3" aria-hidden="true" />
                <span>{noteBusy ? 'Upravujem...' : 'Učesať poznámku'}</span>
              </button>
            </div>

            {noteError && (
              <p className="font-ui text-xs text-[#f0b9a9]">{noteError}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={noteKind}
                onChange={(e) => setNoteKind(e.target.value as BookNoteKind)}
                aria-label="Druh poznámky"
                className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd]"
              >
                {(Object.keys(BOOK_NOTE_KIND_LABELS) as BookNoteKind[]).map((k) => (
                  <option key={k} value={k} className="bg-[#120d0a]">
                    {BOOK_NOTE_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Krátky nadpis (voliteľné)"
                aria-label="Nadpis poznámky"
                className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
              />
              <input
                type="text"
                value={noteLocation}
                onChange={(e) => setNoteLocation(e.target.value)}
                placeholder="Strana / kapitola (napr. s. 42)"
                aria-label="Miesto v knihe"
                className="px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
              />
            </div>

            <textarea
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Zapíš myšlienku, citát alebo postreh..."
              aria-label="Text poznámky"
              className="w-full px-3 py-2 rounded-sm bg-[#0f0b08] border border-[#b58d46]/35 text-sm font-book text-[#f5ead6] placeholder:text-[#7c6a54]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={noteTagsText}
                onChange={(e) => setNoteTagsText(e.target.value)}
                placeholder="Štítky oddelené čiarkou (napr. príroda, etika)"
                aria-label="Štítky poznámky"
                className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-sm bg-[#0f0b08] border border-[#b58d46]/30 text-xs font-ui text-[#efe3cd] placeholder:text-[#7c6a54]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNoteOpen(false)}
                  className="px-3 py-1.5 rounded-sm font-ui text-xs text-[#c7b396] hover:text-[#f6ebd7] cursor-pointer"
                >
                  Zrušiť
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickNote}
                  className="px-3.5 py-1.5 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
                >
                  Uložiť poznámku
                </button>
              </div>
            </div>

            {noteProposal && (
              <div className="p-3 rounded-sm border border-[#c99b4f]/50 bg-[#231912] space-y-2">
                <p className="font-ui text-[11px] text-[#e8c682] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Návrh úpravy poznámky ({noteProposal.source === 'ai' ? 'AI pomoc' : 'lokálna úprava'}):</span>
                </p>
                <p className="font-book text-sm text-[#f4ead7] leading-snug">{noteProposal.cleanedText}</p>
                {noteProposal.suggestedTags.length > 0 && (
                  <p className="font-ui text-[11px] text-[#cbb595]">
                    Navrhované štítky: {noteProposal.suggestedTags.join(', ')}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNoteText(noteProposal.cleanedText);
                      if (noteProposal.cleanedTitle) setNoteTitle(noteProposal.cleanedTitle);
                      setNoteKind(noteProposal.suggestedKind);
                      if (noteProposal.suggestedTags.length > 0) {
                        const existing = noteTagsText
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean);
                        setNoteTagsText(Array.from(new Set([...existing, ...noteProposal.suggestedTags])).join(', '));
                      }
                      setNoteProposal(null);
                    }}
                    className="px-3 py-1 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
                  >
                    Prijať návrh
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteProposal(null)}
                    className="px-2.5 py-1 rounded-sm font-ui text-xs text-[#cbb595] hover:text-[#f5ebd9] cursor-pointer"
                  >
                    Zahodiť
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Warm cream scrollable book page */}
        <div className="flex-1 overflow-y-auto bg-[#fcf5e3] text-[#150c06] px-6 sm:px-12 py-8 sm:py-10 space-y-8 selection:bg-[#d8b878]/40">
          {pages.spreads.map((spread, idx) => (
            <section
              key={`${spread.kind}-${idx}`}
              className={idx > 0 ? 'pt-7 border-t border-[#8a6d43]/25' : ''}
            >
              <div className="space-y-3">
                {spread.lines.map((line, lIdx) => {
                  if (line.kind === 'kicker') {
                    return (
                      <p
                        key={lIdx}
                        className="font-ui text-[11px] uppercase tracking-[0.2em] text-[#7a5d36]"
                      >
                        {line.text}
                      </p>
                    );
                  }
                  if (line.kind === 'heading') {
                    return (
                      <h3
                        key={lIdx}
                        className="font-book text-2xl sm:text-3xl font-bold text-[#140c06] leading-tight"
                      >
                        {line.text}
                      </h3>
                    );
                  }
                  if (line.kind === 'subheading') {
                    return (
                      <h4
                        key={lIdx}
                        className="font-book italic text-lg sm:text-xl text-[#3c2714] pt-1"
                      >
                        {line.text}
                      </h4>
                    );
                  }
                  if (line.kind === 'rule') {
                    return <hr key={lIdx} className="border-t border-[#8a6d43]/35 my-3" />;
                  }
                  if (line.kind === 'spacer') {
                    return <div key={lIdx} className="h-2" />;
                  }
                  if (line.kind === 'badge') {
                    return (
                      <p
                        key={lIdx}
                        className="inline-block px-2 py-0.5 rounded-xs bg-[#e9d9b8] font-ui text-[11px] font-medium text-[#53381b]"
                      >
                        {line.text}
                      </p>
                    );
                  }
                  if (line.kind === 'kv') {
                    return (
                      <div key={lIdx} className="grid grid-cols-[140px_1fr] gap-3 items-baseline text-base font-book">
                        <span className="font-ui text-xs uppercase tracking-wide text-[#6b4f2d]">
                          {line.label}
                        </span>
                        <span className="text-[#190f08]">{line.value}</span>
                      </div>
                    );
                  }
                  if (line.kind === 'quote') {
                    return (
                      <blockquote
                        key={lIdx}
                        className="pl-4 border-l-2 border-[#9e783f] font-book italic text-base sm:text-lg text-[#24160b] leading-relaxed"
                      >
                        „{line.text}“
                      </blockquote>
                    );
                  }
                  return (
                    <p
                      key={lIdx}
                      className="font-book text-base sm:text-lg text-[#1a1008] leading-relaxed whitespace-pre-line"
                    >
                      {line.text}
                    </p>
                  );
                })}
              </div>

              {/* Direct anchor targets for citations scrolling directly to chapter/note */}
              {spread.kind === 'content' && book.content?.chapters?.length ? (
                <div className="sr-only">
                  {book.content.chapters.map((c) => (
                    <span key={c.id} id={`reader-chapter-${c.id}`} />
                  ))}
                </div>
              ) : null}
            </section>
          ))}

          {/* Interactive chapter & note anchor section for exact citation highlights */}
          {(highlightNoteId || highlightChapterId) && (
            <div className="pt-4 border-t border-[#8a6d43]/25 space-y-3">
              {book.content?.chapters
                .filter((ch) => ch.id === highlightChapterId)
                .map((ch) => (
                  <div
                    key={ch.id}
                    id={`reader-chapter-${ch.id}`}
                    className="p-4 rounded-sm bg-[#f2e2bf] border border-[#a57b3b]/60"
                  >
                    <p className="font-ui text-[11px] uppercase tracking-wider text-[#6e4e24]">
                      Citovaná kapitola
                    </p>
                    <p className="font-book text-lg font-semibold text-[#160e07] mt-0.5">{ch.title}</p>
                    <p className="font-book text-base text-[#23150b] mt-1">{ch.text}</p>
                  </div>
                ))}
              {book.notes
                .filter((n) => n.id === highlightNoteId)
                .map((n) => (
                  <div
                    key={n.id}
                    id={`reader-note-${n.id}`}
                    className="p-4 rounded-sm bg-[#f2e2bf] border border-[#a57b3b]/60"
                  >
                    <p className="font-ui text-[11px] uppercase tracking-wider text-[#6e4e24]">
                      Citovaná poznámka · {BOOK_NOTE_KIND_LABELS[n.kind]}
                      {n.location ? ` · ${n.location}` : ''}
                    </p>
                    {n.title && (
                      <p className="font-book text-lg font-semibold text-[#160e07] mt-0.5">{n.title}</p>
                    )}
                    <p className="font-book text-base text-[#23150b] mt-1">{n.text}</p>
                  </div>
                ))}
            </div>
          )}

          {!authorsDisplay && book.notes.length === 0 && !book.description && (
            <p className="font-book italic text-sm text-[#6b5336] pt-2">
              Kniha zatiaľ obsahuje iba základný záznam. Kedykoľvek môžeš pridať poznámku alebo ďalšie údaje.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
