import type { BookRecord, ReadingStatus } from './bookModel';
import { cosineSimilarity, type LibraryChunk } from './chunkIndex';
import { doesReadHistoryMatchYear, doesWrittenDateMatchRange } from './dateParser';

export type LibrarySearchMode = 'specific' | 'fulltext' | 'semantic';

export interface LibrarySearchFilters {
  query?: string;
  mode?: LibrarySearchMode;
  status?: ReadingStatus | 'all';
  genre?: string;
  tag?: string;
  writtenYearFrom?: number | null;
  writtenYearTo?: number | null;
  readYear?: number | null;
}

export interface SearchHit {
  book: BookRecord;
  score: number;
  snippet?: string;
  matchLocation?: string;
  matchedNoteId?: string;
  matchedChapterId?: string;
}

export interface LibrarySearchResponse {
  hits: SearchHit[];
  mode: LibrarySearchMode;
  usedFallbackNotice?: string;
}

export interface LibraryCitation {
  bookId: string;
  title: string;
  author: string;
  noteId?: string;
  chapterId?: string;
  sourceLabel: string;
  excerpt: string;
}

export interface LibraryAskResult {
  answer: string;
  citations: LibraryCitation[];
  usedOfflineFallback: boolean;
  notice?: string;
}

export function normalizeTextForSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenizeNormalized(input: string): string[] {
  return normalizeTextForSearch(input)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

/**
 * Lightweight Slovak suffix stemmer + thematic synonym groups for offline semantic search.
 */
function stemSlovakToken(word: string): string {
  if (word.length <= 3) return word;
  const suffixes = [
    'iami', 'ami', 'ovi', 'och', 'och', 'mi', 'ou', 'ov', 'om', 'em', 'am',
    'ho', 'mu', 'ej', 'ym', 'im', 'ych', 'ich', 'ost', 'stvo', 'stva', 'stvo',
    'nosti', 'nost', 'anie', 'enie', 'ovat', 'ny', 'na', 'ne', 'ni', 'sky', 'ska', 'ske',
    'a', 'e', 'i', 'o', 'u', 'y',
  ];
  for (const suf of suffixes) {
    if (word.length - suf.length >= 3 && word.endsWith(suf)) {
      return word.slice(0, word.length - suf.length);
    }
  }
  return word;
}

const SLOVAK_THEMATIC_GROUPS: readonly (readonly string[])[] = [
  ['laska', 'lubost', 'city', 'srdce', 'vasen', 'vztah', 'romant'],
  ['priroda', 'les', 'hory', 'vrch', 'rieka', 'more', 'voda', 'dazd', 'strom', 'kraj'],
  ['sloboda', 'odvaha', 'hrdina', 'boj', 'vojna', 'mier', 'spravodl', 'vernost', 'cest'],
  ['smutok', 'smrt', 'noc', 'tma', 'ticho', 'samota', 'nostalg', 'tajom', 'strach', 'duch', 'gotick'],
  ['rodina', 'domov', 'generac', 'tradic', 'dedin', 'koren', 'deti', 'minul'],
  ['filozof', 'myslien', 'vedom', 'mudr', 'poznan', 'cas', 'zmysel', 'dusa', 'pravd', 'etika'],
  ['cesta', 'putovan', 'dobrodruz', 'vyprav', 'svet', 'krajin', 'ostrov', 'poklad'],
  ['hudba', 'basen', 'poez', 'vers', 'piesen', 'krasa', 'umen'],
];

function expandQueryConcepts(tokens: readonly string[]): Set<string> {
  const expanded = new Set<string>();
  for (const raw of tokens) {
    expanded.add(raw);
    const stem = stemSlovakToken(raw);
    expanded.add(stem);
    for (const group of SLOVAK_THEMATIC_GROUPS) {
      if (group.some((g) => raw.startsWith(g) || stem.startsWith(g) || g.startsWith(stem))) {
        for (const g of group) expanded.add(g);
      }
    }
  }
  return expanded;
}

function boundedLevenshtein(a: string, b: string, maxDist = 1): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;

  for (let i = 1; i < rows; i++) {
    let currPrev = i;
    const nextRow = new Array<number>(cols);
    nextRow[0] = i;
    let rowMin = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j] + 1, currPrev + 1, prev[j - 1] + cost);
      nextRow[j] = val;
      currPrev = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j < cols; j++) prev[j] = nextRow[j];
  }
  return prev[cols - 1];
}

function makeSnippet(rawText: string, terms: readonly string[]): string {
  const clean = rawText.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= 150) return clean;
  const norm = normalizeTextForSearch(clean);
  let pos = -1;
  for (const term of terms) {
    if (term.length < 2) continue;
    const idx = norm.indexOf(term);
    if (idx !== -1 && (pos === -1 || idx < pos)) pos = idx;
  }
  if (pos <= 35) return `${clean.slice(0, 145)}…`;
  const start = Math.max(0, pos - 40);
  const end = Math.min(clean.length, start + 145);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export function matchesStructuralFilters(book: BookRecord, filters: LibrarySearchFilters): boolean {
  if (filters.status && filters.status !== 'all' && book.readingStatus !== filters.status) {
    return false;
  }
  if (filters.genre && filters.genre !== 'all') {
    if (normalizeTextForSearch(book.genre) !== normalizeTextForSearch(filters.genre)) {
      return false;
    }
  }
  if (filters.tag && filters.tag !== 'all') {
    const targetTag = normalizeTextForSearch(filters.tag);
    const hasTag = (book.tags ?? []).some((t) => normalizeTextForSearch(t) === targetTag) ||
      (book.notes ?? []).some((n) => n.tags.some((t) => normalizeTextForSearch(t) === targetTag));
    if (!hasTag) return false;
  }
  if (
    (typeof filters.writtenYearFrom === 'number' && Number.isFinite(filters.writtenYearFrom)) ||
    (typeof filters.writtenYearTo === 'number' && Number.isFinite(filters.writtenYearTo))
  ) {
    const dateInfo =
      book.writtenDate ??
      (typeof book.year === 'number' ? { raw: String(book.year), yearStart: book.year, yearEnd: book.year } : undefined);
    if (!doesWrittenDateMatchRange(dateInfo, filters.writtenYearFrom ?? undefined, filters.writtenYearTo ?? undefined)) {
      return false;
    }
  }
  if (typeof filters.readYear === 'number' && Number.isFinite(filters.readYear)) {
    if (!doesReadHistoryMatchYear(book.readHistory, filters.readYear)) {
      return false;
    }
  }
  return true;
}

export function searchLibraryCatalog(params: {
  books: readonly BookRecord[];
  chunks?: readonly LibraryChunk[];
  filters: LibrarySearchFilters;
  queryEmbedding?: readonly number[];
}): LibrarySearchResponse {
  const { books, chunks = [], filters, queryEmbedding } = params;
  const mode: LibrarySearchMode = filters.mode ?? 'specific';
  const filteredBooks = books.filter((b) => matchesStructuralFilters(b, filters));
  const rawQuery = (filters.query ?? '').trim();

  if (!rawQuery) {
    return {
      mode,
      hits: filteredBooks.map((book) => ({ book, score: 1 })),
    };
  }

  const normQuery = normalizeTextForSearch(rawQuery);
  const queryTokens = tokenizeNormalized(rawQuery);
  const chunkByBook = new Map<string, LibraryChunk[]>();
  for (const ch of chunks) {
    const arr = chunkByBook.get(ch.bookId);
    if (arr) arr.push(ch);
    else chunkByBook.set(ch.bookId, [ch]);
  }

  if (mode === 'specific') {
    const hits: SearchHit[] = [];
    for (const book of filteredBooks) {
      const titleNorm = normalizeTextForSearch(book.title);
      const authorNorm = normalizeTextForSearch(book.authors?.length ? book.authors.join(' ') : book.author);
      const isbnNorm = normalizeTextForSearch(book.isbn ?? '');
      const tagNorm = normalizeTextForSearch((book.tags ?? []).join(' '));
      const descNorm = normalizeTextForSearch(book.description ?? '');

      let score = 0;
      let matchLocation: string | undefined;
      let snippet: string | undefined;
      let matchedNoteId: string | undefined;

      if (titleNorm.includes(normQuery)) {
        score += titleNorm === normQuery ? 120 : 85;
        matchLocation = 'Názov';
      }
      if (authorNorm.includes(normQuery)) {
        score += 75;
        matchLocation = matchLocation ?? 'Autor';
      }
      if (isbnNorm && isbnNorm.includes(normQuery)) {
        score += 90;
        matchLocation = matchLocation ?? 'ISBN';
      }
      if (tagNorm.includes(normQuery)) {
        score += 55;
        matchLocation = matchLocation ?? 'Štítky';
      }

      // Check notes and chapters explicitly in specific mode too if exact/typo term matches
      for (const note of book.notes ?? []) {
        const noteText = normalizeTextForSearch(`${note.title ?? ''} ${note.text} ${note.tags.join(' ')}`);
        if (noteText.includes(normQuery)) {
          score += 50;
          if (!snippet) {
            snippet = makeSnippet(note.text, queryTokens);
            matchLocation = matchLocation ?? 'Poznámka';
            matchedNoteId = note.id;
          }
        }
      }

      if (descNorm.includes(normQuery)) {
        score += 40;
        if (!snippet) {
          snippet = makeSnippet(book.description, queryTokens);
          matchLocation = matchLocation ?? 'Popis';
        }
      }

      // Gentle typo tolerance (edit distance <= 1 for tokens >= 4 chars)
      if (score === 0 && queryTokens.length > 0) {
        const candidateWords = tokenizeNormalized(
          `${book.title} ${book.author} ${book.genre} ${(book.tags ?? []).join(' ')} ${(book.notes ?? []).map((n) => n.text).join(' ')}`,
        );
        let matchedTokens = 0;
        for (const qt of queryTokens) {
          if (candidateWords.some((cw) => cw.includes(qt) || (qt.length >= 4 && boundedLevenshtein(qt, cw, 1) <= 1))) {
            matchedTokens++;
          }
        }
        if (matchedTokens === queryTokens.length) {
          score = 35;
          matchLocation = 'Približná zhoda';
        }
      }

      if (score > 0) {
        hits.push({ book, score, snippet, matchLocation, matchedNoteId });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.book.title.localeCompare(b.book.title, 'sk'));
    return { mode, hits };
  }

  if (mode === 'fulltext') {
    const hits: SearchHit[] = [];
    // Pri jednom až dvoch slovách musia sedieť všetky, pri dlhšom dopyte aspoň 60 %.
    const uniqueTerms = new Set(queryTokens).size;
    const requiredTerms = uniqueTerms <= 2 ? uniqueTerms : Math.ceil(uniqueTerms * 0.6);
    for (const book of filteredBooks) {
      const matchedTerms = new Set<string>();
      let score = 0;
      let bestFieldWeight = 0;
      let snippet: string | undefined;
      let matchLocation: string | undefined;
      let matchedNoteId: string | undefined;
      let matchedChapterId: string | undefined;

      const checkField = (raw: string, weight: number, label: string, noteId?: string, chapterId?: string) => {
        if (!raw.trim()) return;
        const norm = normalizeTextForSearch(raw);
        const rawTokens = tokenizeNormalized(raw);
        if (rawTokens.length === 0) return;
        const rawStems = rawTokens.map(stemSlovakToken);

        let fieldPoints = 0;
        let matchedQueryTokens = 0;

        // Exact full query phrase match gives highest weight
        if (norm.includes(normQuery)) {
          fieldPoints += 6.0;
        }

        for (const qt of queryTokens) {
          const qs = stemSlovakToken(qt);
          const qPrefix4 = qt.slice(0, Math.max(4, qt.length - 3));

          let bestTokenWeight = 0;
          for (let i = 0; i < rawTokens.length; i++) {
            const rt = rawTokens[i];
            const rs = rawStems[i];

            if (rt === qt) {
              // Exact word match
              bestTokenWeight = Math.max(bestTokenWeight, 3.2);
            } else if (rs === qs) {
              // Exact stem match (e.g. jazere -> jazer, jazero -> jazer)
              bestTokenWeight = Math.max(bestTokenWeight, 2.4);
            } else if (
              (qs.length >= 4 && rs.startsWith(qs)) ||
              (rs.length >= 4 && qs.startsWith(rs)) ||
              (qt.length >= 4 && rt.length >= 4 && rt.startsWith(qPrefix4))
            ) {
              // Stem prefix or 4-letter word root match (e.g. zenevske -> zenev, zenevskom -> zenevsk)
              bestTokenWeight = Math.max(bestTokenWeight, 1.8);
            } else if ((qt.length >= 3 && rt.includes(qt)) || (rt.length >= 4 && qt.includes(rt))) {
              bestTokenWeight = Math.max(bestTokenWeight, 1.2);
            }
          }

          if (bestTokenWeight > 0) {
              matchedTerms.add(qt);
            matchedQueryTokens++;
            fieldPoints += bestTokenWeight;
          }
        }

        // Bonus for matching all query tokens in the same field
        if (queryTokens.length > 1 && matchedQueryTokens === queryTokens.length) {
          fieldPoints += 3.0;
        }

        if (fieldPoints > 0) {
          const fieldScore = weight * fieldPoints;
          score += fieldScore;
          if (fieldScore > bestFieldWeight) {
            bestFieldWeight = fieldScore;
            matchLocation = label;
            const snippetTerms = [
              ...queryTokens,
              ...queryTokens.map(stemSlovakToken),
              ...queryTokens.filter((t) => t.length >= 4).map((t) => t.slice(0, 4)),
            ];
            snippet = makeSnippet(raw, snippetTerms);
            matchedNoteId = noteId;
            matchedChapterId = chapterId;
          }
        }
      };

      checkField(book.title, 26, 'Názov');
      checkField(book.authors?.length ? book.authors.join(', ') : book.author, 20, 'Autor');
      checkField((book.tags ?? []).join(', '), 18, 'Štítky');
      checkField(book.genre, 12, 'Žáner');
      checkField(book.description, 15, 'Popis');
      if (book.content?.summary) {
        checkField(book.content.summary, 16, 'Zhrnutie obsahu');
      }
      for (const ch of book.content?.chapters ?? []) {
        checkField(`${ch.title} — ${ch.text}`, 14, `Kapitola: ${ch.title}`, undefined, ch.id);
      }
      for (const note of book.notes ?? []) {
        checkField(
          `${note.title ?? ''} ${note.text} ${note.tags.join(' ')}`.trim(),
          19,
          note.title ? `Poznámka: ${note.title}` : 'Poznámka',
          note.id,
        );
      }

      if (score > 0 && matchedTerms.size >= requiredTerms) {
        hits.push({ book, score, snippet, matchLocation, matchedNoteId, matchedChapterId });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.book.title.localeCompare(b.book.title, 'sk'));
    return { mode, hits };
  }

  // mode === 'semantic'
  const hasEmbeddings = Boolean(queryEmbedding && queryEmbedding.length > 0 && chunks.some((c) => c.embedding && c.embedding.length > 0));
  const queryConcepts = expandQueryConcepts(queryTokens);
  const hits: SearchHit[] = [];

  for (const book of filteredBooks) {
    const bookChunks = chunkByBook.get(book.id) ?? [];
    let bestScore = 0;
    let bestChunk: LibraryChunk | undefined;

    if (hasEmbeddings && queryEmbedding) {
      for (const ch of bookChunks) {
        if (ch.embedding && ch.embedding.length > 0) {
          const sim = cosineSimilarity(queryEmbedding, ch.embedding);
          if (sim > bestScore) {
            bestScore = sim;
            bestChunk = ch;
          }
        }
      }
    }

    // Lexical / Slovak-stem / thematic overlap score (always computed as fallback or tie-booster)
    const fallbackText = [
      book.title,
      book.author,
      book.genre,
      book.description,
      book.content?.summary ?? '',
      ...(book.content?.chapters ?? []).map((c) => `${c.title} ${c.text}`),
      ...(book.notes ?? []).map((n) => `${n.title ?? ''} ${n.text} ${n.tags.join(' ')}`),
      ...(book.tags ?? []),
    ].join(' ');

    const bookTokens = tokenizeNormalized(fallbackText);
    const bookTokenSet = new Set(bookTokens);
    const bookStems = new Set(bookTokens.map(stemSlovakToken));
    const exactQueryStems = new Set(queryTokens.map(stemSlovakToken));

    let exactMatches = 0;
    for (const qt of queryTokens) {
      const qStem = stemSlovakToken(qt);
      const hitExact =
        bookTokenSet.has(qt) ||
        (qt.length >= 3 && bookTokens.some((bt) => bt.includes(qt))) ||
        (qStem.length >= 3 && Array.from(bookStems).some((bs) => bs.length >= 3 && (bs.startsWith(qStem) || qStem.startsWith(bs))));
      if (hitExact) exactMatches++;
    }

    let conceptMatches = 0;
    for (const qc of queryConcepts) {
      const hitConcept =
        bookTokenSet.has(qc) ||
        (qc.length >= 3 && bookTokens.some((bt) => bt.includes(qc))) ||
        (qc.length >= 3 && Array.from(bookStems).some((bs) => bs.length >= 3 && (bs.startsWith(qc) || qc.startsWith(bs))));
      if (hitConcept) {
        conceptMatches++;
      }
    }
    const conceptRatio = queryConcepts.size > 0 ? conceptMatches / queryConcepts.size : 0;
    const exactBoost = exactQueryStems.size > 0 ? (exactMatches / exactQueryStems.size) * 80 : 0;

    if (!hasEmbeddings) {
      if (conceptMatches > 0) {
        // Pick most informative matching chunk for snippet
        let topChunkScore = -1;
        for (const ch of bookChunks) {
          const cTokens = tokenizeNormalized(ch.text);
          const cStems = new Set(cTokens.map(stemSlovakToken));
          const exactOverlap = queryTokens.filter((qt) => {
            const qs = stemSlovakToken(qt);
            return cTokens.includes(qt) || (qs.length >= 3 && Array.from(cStems).some((cs) => cs.length >= 3 && (cs.startsWith(qs) || qs.startsWith(cs))));
          }).length;
          const conceptOverlap = Array.from(queryConcepts).filter(
            (qc) => cTokens.includes(qc) || (qc.length >= 3 && cTokens.some((t) => t.includes(qc))),
          ).length;
          const chunkScore = exactOverlap * 10 + conceptOverlap;
          if (chunkScore > topChunkScore) {
            topChunkScore = chunkScore;
            bestChunk = ch;
          }
        }
        bestScore = exactBoost + conceptRatio * 40 + conceptMatches;
      }
    } else if (bestScore > 0.22 || conceptMatches > 0) {
      bestScore = bestScore * 100 + exactBoost * 0.4 + conceptRatio * 15;
    }

    if (bestScore > (hasEmbeddings ? 22 : 0)) {
      hits.push({
        book,
        score: bestScore,
        snippet: bestChunk ? makeSnippet(bestChunk.text, Array.from(queryConcepts)) : makeSnippet(book.description, queryTokens),
        matchLocation: bestChunk?.sourceLabel ?? 'Významová zhoda',
        matchedNoteId: bestChunk?.sourceKind === 'note' ? bestChunk.sourceRefId : undefined,
        matchedChapterId: bestChunk?.sourceKind === 'chapter' ? bestChunk.sourceRefId : undefined,
      });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.book.title.localeCompare(b.book.title, 'sk'));

  return {
    mode,
    hits,
    usedFallbackNotice: hasEmbeddings
      ? undefined
      : 'Významové hľadanie bez externých vektorov používa lokálne slovenské korene slov a tematické skupiny.',
  };
}

/**
 * Answers a natural-language question purely from indexed library chunks when offline or no LLM is active.
 */
export function answerLibraryQuestionOffline(
  books: readonly BookRecord[],
  chunks: readonly LibraryChunk[],
  question: string,
  queryEmbedding?: readonly number[],
): LibraryAskResult {
  const cleanQ = question.trim();
  if (!cleanQ) {
    return {
      answer: 'Napíš otázku o svojich knihách, poznámkach alebo témach v zbierke.',
      citations: [],
      usedOfflineFallback: true,
    };
  }

  const res = searchLibraryCatalog({
    books,
    chunks,
    filters: { query: cleanQ, mode: 'semantic' },
    queryEmbedding,
  });

  if (res.hits.length === 0) {
    return {
      answer: `V aktuálnych záznamoch knižnice som nenašiel priamu zhodu pre otázku „${cleanQ}“. Skús pridať poznámky alebo použiť iné kľúčové slovo.`,
      citations: [],
      usedOfflineFallback: true,
      notice: res.usedFallbackNotice,
    };
  }

  const top = res.hits.slice(0, 4);
  const citations: LibraryCitation[] = top.map((h) => ({
    bookId: h.book.id,
    title: h.book.title,
    author: (h.book.authors?.length ? h.book.authors.join(', ') : h.book.author) || 'Bez uvedeného autora',
    noteId: h.matchedNoteId,
    chapterId: h.matchedChapterId,
    sourceLabel: h.matchLocation ?? 'Záznam knihy',
    excerpt: h.snippet || h.book.description || h.book.title,
  }));

  const summaryLines = citations.map((c, idx) => {
    const snippet = c.excerpt.length > 135 ? `${c.excerpt.slice(0, 132)}…` : c.excerpt;
    return `${idx + 1}. „${c.title}“${c.author ? ` (${c.author})` : ''} [${c.sourceLabel}]: ${snippet}`;
  });

  return {
    answer: `Podľa tvojej knižnice sa k otázke najviac viažu tieto knihy a zápisky:\n\n${summaryLines.join('\n')}`,
    citations,
    usedOfflineFallback: true,
    notice: 'Odpoveď zostavená lokálne bez pripojenia k jazykovému modelu.',
  };
}
