import {
  BOOK_NOTE_KIND_LABELS,
  READING_STATUS_LABELS,
  getBookcaseLabel,
  type BookNote,
  type BookRecord,
} from './bookModel';
import { formatWrittenDateSummary } from './dateParser';

export interface BookPageLine {
  kind: 'kicker' | 'heading' | 'subheading' | 'body' | 'kv' | 'badge' | 'spacer' | 'quote' | 'rule';
  text?: string;
  label?: string;
  value?: string;
}

export interface BookSpreadPage {
  index: number; // 0-based page index (right-hand visible leaf per spread)
  title: string;
  kind: 'title' | 'details' | 'content' | 'notes' | 'exlibris';
  lines: BookPageLine[];
}

export interface BuiltBookPages {
  bookId: string;
  spreads: BookSpreadPage[];
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\r?\n+/);
  const out: string[] = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const clean = paragraphs[p].trim();
    if (!clean) continue;
    const words = clean.split(/\s+/);
    let line = '';
    for (const w of words) {
      if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= maxChars) {
        line += ` ${w}`;
      } else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * Builds an ordered list of editorial pages shared by the 3D open book and Calm Reader.
 * Empty fields are strictly omitted so user-created minimal books stay clean.
 */
export function buildBookPages(book: BookRecord): BuiltBookPages {
  const spreads: BookSpreadPage[] = [];

  // 1. Title & Opening Page (always Page 1)
  const titleLines: BookPageLine[] = [
    { kind: 'kicker', text: 'TICHÁ ČITÁREŇ' },
    { kind: 'spacer' },
    { kind: 'heading', text: book.title.trim() },
  ];

  const authorsText = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();
  if (authorsText) {
    titleLines.push({ kind: 'subheading', text: authorsText });
  }
  titleLines.push({ kind: 'rule' });

  const desc = (book.description ?? '').trim();
  if (desc) {
    titleLines.push({ kind: 'body', text: desc });
  }

  spreads.push({
    index: spreads.length,
    title: 'Titulný list',
    kind: 'title',
    lines: titleLines,
  });

  // 2. Details Page (only non-empty bibliographic & reading metadata)
  const detailLines: BookPageLine[] = [];
  const writtenSummary = book.writtenDate
    ? formatWrittenDateSummary(book.writtenDate)
    : typeof book.year === 'number'
      ? String(book.year)
      : '';
  if (writtenSummary) {
    detailLines.push({ kind: 'kv', label: 'Doba napísania', value: writtenSummary });
  }
  if (book.genre?.trim()) {
    detailLines.push({ kind: 'kv', label: 'Žáner', value: book.genre.trim() });
  }
  if (book.language?.trim()) {
    detailLines.push({ kind: 'kv', label: 'Jazyk', value: book.language.trim() });
  }
  detailLines.push({
    kind: 'kv',
    label: 'Stav čítania',
    value: READING_STATUS_LABELS[book.readingStatus] ?? 'Chcem čítať',
  });
  if (typeof book.rating === 'number' && book.rating > 0) {
    detailLines.push({ kind: 'kv', label: 'Hodnotenie', value: `${'★'.repeat(Math.min(5, Math.round(book.rating)))} (${book.rating}/5)` });
  }
  if (book.isbn?.trim()) {
    detailLines.push({ kind: 'kv', label: 'ISBN', value: book.isbn.trim() });
  }
  if (book.tags && book.tags.length > 0) {
    detailLines.push({ kind: 'kv', label: 'Štítky', value: book.tags.join(', ') });
  }
  if (book.readHistory && book.readHistory.length > 0) {
    const historyStr = book.readHistory
      .map((ev) => (ev.impression ? `${ev.raw} — ${ev.impression}` : ev.raw))
      .join(' · ');
    detailLines.push({ kind: 'kv', label: 'Prečítané', value: historyStr });
  }

  if (detailLines.length > 0) {
    spreads.push({
      index: spreads.length,
      title: 'Údaje o diele',
      kind: 'details',
      lines: [
        { kind: 'kicker', text: 'BIBLIOGRAFICKÉ ÚDAJE' },
        { kind: 'heading', text: 'Záznam o vydaní' },
        { kind: 'rule' },
        ...detailLines,
      ],
    });
  }

  // 3. Content & Chapters (if present)
  const contentSummary = book.content?.summary?.trim();
  const chapters = book.content?.chapters?.filter((c) => c.title.trim() || c.text.trim()) ?? [];
  if (contentSummary || chapters.length > 0) {
    const maxWeightPerPage = 13;
    let currentLines: BookPageLine[] = [
      { kind: 'kicker', text: 'OBSAH A KAPITOLY' },
      { kind: 'heading', text: 'Osnova diela' },
      { kind: 'rule' },
    ];
    let weight = 3;

    const flushContentPage = () => {
      spreads.push({
        index: spreads.length,
        title: 'Obsah a kapitoly',
        kind: 'content',
        lines: currentLines,
      });
      currentLines = [
        { kind: 'kicker', text: 'OBSAH A KAPITOLY (POKRAČOVANIE)' },
        { kind: 'rule' },
      ];
      weight = 2;
    };

    if (contentSummary) {
      currentLines.push({ kind: 'subheading', text: 'Stručné zhrnutie' });
      currentLines.push({ kind: 'body', text: contentSummary });
      weight += 2 + Math.ceil(wrapTextLines(contentSummary, 40).length * 0.8);
    }

    for (const ch of chapters) {
      const chBody = ch.text.trim();
      const needed = 1.5 + (chBody ? Math.ceil(wrapTextLines(chBody, 40).length * 0.75) : 0);
      if (weight > 4 && weight + needed > maxWeightPerPage) {
        flushContentPage();
      }
      if (ch.title.trim()) {
        currentLines.push({ kind: 'subheading', text: ch.title.trim() });
      }
      if (chBody) {
        currentLines.push({ kind: 'body', text: chBody });
      }
      weight += needed;
    }

    if (currentLines.length > 2) {
      spreads.push({
        index: spreads.length,
        title: 'Obsah a kapitoly',
        kind: 'content',
        lines: currentLines,
      });
    }
  }

  // 4. Independent Notes (if present)
  const notes: BookNote[] = book.notes ?? [];
  if (notes.length > 0) {
    let currentLines: BookPageLine[] = [
      { kind: 'kicker', text: 'ČITATEĽSKÉ POZNÁMKY' },
      { kind: 'heading', text: 'Zápisky k dielu' },
      { kind: 'rule' },
    ];
    let weight = 3;

    const flushNotePage = () => {
      spreads.push({
        index: spreads.length,
        title: 'Poznámky',
        kind: 'notes',
        lines: currentLines,
      });
      currentLines = [
        { kind: 'kicker', text: 'ČITATEĽSKÉ POZNÁMKY (POKRAČOVANIE)' },
        { kind: 'rule' },
      ];
      weight = 2;
    };

    for (const note of notes) {
      const kindLabel = BOOK_NOTE_KIND_LABELS[note.kind] ?? 'Myšlienka';
      const metaParts = [kindLabel];
      if (note.location?.trim()) metaParts.push(note.location.trim());
      if (note.tags.length > 0) metaParts.push(note.tags.join(', '));
      const estLines = wrapTextLines(note.text, 40).length;
      const needed = 2 + Math.ceil(estLines * 0.8);

      if (weight > 4 && weight + needed > 13) {
        flushNotePage();
      }
      currentLines.push({ kind: 'badge', text: metaParts.join(' · ') });
      if (note.title?.trim()) {
        currentLines.push({ kind: 'subheading', text: note.title.trim() });
      }
      currentLines.push({
        kind: note.kind === 'quote' ? 'quote' : 'body',
        text: note.text.trim(),
      });
      currentLines.push({ kind: 'spacer' });
      weight += needed;
    }

    if (currentLines.length > 2) {
      spreads.push({
        index: spreads.length,
        title: 'Poznámky',
        kind: 'notes',
        lines: currentLines,
      });
    }
  }

  // 5. Final Ex Libris & Shelf Provenance Page
  const exLines: BookPageLine[] = [
    { kind: 'kicker', text: 'EX LIBRIS' },
    { kind: 'heading', text: 'Tichá čitáreň' },
    { kind: 'rule' },
    { kind: 'kv', label: 'Umiestnenie', value: getBookcaseLabel(book.placement.bookcaseId) },
    {
      kind: 'kv',
      label: 'Polica',
      value: `${book.placement.bayIndex + 1}. oddiel · ${book.placement.shelfIndex + 1}. polica`,
    },
  ];
  if (book.addedAt?.trim()) {
    exLines.push({ kind: 'kv', label: 'Zaradené do zbierky', value: book.addedAt.trim() });
  }
  const SLOVAK_PROVENANCE_FIELD_LABELS: Record<string, string> = {
    authors: 'autori',
    author: 'autori',
    writtenDate: 'doba napísania',
    year: 'doba napísania',
    isbn: 'ISBN',
    cover: 'obálka',
    coverUrl: 'obálka',
    hasCustomCover: 'obálka',
    description: 'popis',
    content: 'obsah',
    genre: 'žáner',
    language: 'jazyk',
    metadata: 'záznam',
  };

  const provEntries = Object.entries(book.provenance ?? {});
  if (provEntries.length > 0) {
    const provLabels = provEntries.map(([field, rec]) => {
      const fieldLabel = SLOVAK_PROVENANCE_FIELD_LABELS[field] ?? field;
      const src = rec.source === 'open-library' ? 'Open Library' : rec.source === 'ai' ? 'AI pomoc' : 'Vlastný zápis';
      return `${fieldLabel}: ${src}`;
    });
    exLines.push({ kind: 'kv', label: 'Pôvod údajov', value: provLabels.join(' · ') });
  }

  spreads.push({
    index: spreads.length,
    title: 'Ex libris',
    kind: 'exlibris',
    lines: exLines,
  });

  return {
    bookId: book.id,
    spreads,
  };
}
