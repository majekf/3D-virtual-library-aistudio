import type { BookRecord } from './bookModel';
import { formatWrittenDateSummary } from './dateParser';

export type ChunkSourceKind = 'metadata' | 'description' | 'summary' | 'chapter' | 'note';

export interface LibraryChunk {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  sourceKind: ChunkSourceKind;
  sourceRefId?: string;
  sourceLabel: string;
  text: string;
  textHash: string;
  embedding?: number[];
  embeddingModel?: string;
  updatedAt: string;
}

export interface ChunkReconcileResult {
  chunks: LibraryChunk[];
  addedOrUpdatedIds: string[];
  removedIds: string[];
}

export interface EmbeddingProvider {
  modelName: string;
  embedTexts(texts: string[]): Promise<number[][]>;
}

/**
 * Deterministic fast FNV-1a 32-bit hash encoded in hex for incremental chunk diffing.
 */
export function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function extractBookChunks(book: BookRecord): LibraryChunk[] {
  const chunks: LibraryChunk[] = [];
  const bookAuthor = (book.authors?.length ? book.authors.join(', ') : book.author ?? '').trim();
  const updatedAt = book.updatedAt || book.createdAt || new Date().toISOString();

  // 1. Metadata chunk (always generated per book)
  const metaParts: string[] = [book.title.trim()];
  if (bookAuthor) metaParts.push(`Autor: ${bookAuthor}`);
  const dateStr = book.writtenDate
    ? formatWrittenDateSummary(book.writtenDate)
    : typeof book.year === 'number'
      ? String(book.year)
      : '';
  if (dateStr) metaParts.push(`Rok: ${dateStr}`);
  if (book.genre?.trim()) metaParts.push(`Žáner: ${book.genre.trim()}`);
  if (book.language?.trim()) metaParts.push(`Jazyk: ${book.language.trim()}`);
  if (book.isbn?.trim()) metaParts.push(`ISBN: ${book.isbn.trim()}`);
  if (book.tags && book.tags.length > 0) metaParts.push(`Štítky: ${book.tags.join(', ')}`);
  const metaText = metaParts.join(' · ');

  chunks.push({
    id: `${book.id}::metadata`,
    bookId: book.id,
    bookTitle: book.title,
    bookAuthor,
    sourceKind: 'metadata',
    sourceLabel: 'Názov a údaje',
    text: metaText,
    textHash: fnv1aHash(metaText),
    updatedAt,
  });

  // 2. Description chunk
  const desc = book.description?.trim();
  if (desc) {
    chunks.push({
      id: `${book.id}::description`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor,
      sourceKind: 'description',
      sourceLabel: 'Popis',
      text: `${book.title} — ${desc}`,
      textHash: fnv1aHash(`${book.title} — ${desc}`),
      updatedAt,
    });
  }

  // 3. Content summary chunk
  const summary = book.content?.summary?.trim();
  if (summary) {
    const summaryText = `${book.title} · Zhrnutie: ${summary}`;
    chunks.push({
      id: `${book.id}::summary`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor,
      sourceKind: 'summary',
      sourceLabel: 'Zhrnutie obsahu',
      text: summaryText,
      textHash: fnv1aHash(summaryText),
      updatedAt,
    });
  }

  // 4. Chapters
  for (const ch of book.content?.chapters ?? []) {
    const chText = [ch.title.trim(), ch.text.trim()].filter(Boolean).join(': ');
    if (!chText) continue;
    const full = `${book.title} · Kapitola — ${chText}`;
    chunks.push({
      id: `${book.id}::chapter::${ch.id}`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor,
      sourceKind: 'chapter',
      sourceRefId: ch.id,
      sourceLabel: `Kapitola: ${ch.title || 'Bez názvu'}`,
      text: full,
      textHash: fnv1aHash(full),
      updatedAt: book.updatedAt || updatedAt,
    });
  }

  // 5. Independent Notes
  for (const note of book.notes ?? []) {
    const noteBody = [
      note.title?.trim(),
      note.text.trim(),
      note.location?.trim() ? `(${note.location.trim()})` : '',
      note.tags.length > 0 ? `#${note.tags.join(' #')}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (!noteBody) continue;
    const full = `${book.title} · Poznámka — ${noteBody}`;
    chunks.push({
      id: `${book.id}::note::${note.id}`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor,
      sourceKind: 'note',
      sourceRefId: note.id,
      sourceLabel: note.title?.trim() ? `Poznámka: ${note.title.trim()}` : 'Poznámka',
      text: full,
      textHash: fnv1aHash(full),
      updatedAt: note.updatedAt || updatedAt,
    });
  }

  return chunks;
}

/**
 * Reconciles derived chunks against existing chunks, preserving unchanged embeddings
 * and reporting only added/changed or removed chunk IDs.
 */
export function reconcileChunksForCatalog(
  books: readonly BookRecord[],
  existingChunks: readonly LibraryChunk[],
): ChunkReconcileResult {
  const existingMap = new Map<string, LibraryChunk>();
  for (const ch of existingChunks) {
    existingMap.set(ch.id, ch);
  }

  const nextChunks: LibraryChunk[] = [];
  const nextIds = new Set<string>();
  const addedOrUpdatedIds: string[] = [];

  for (const book of books) {
    const freshList = extractBookChunks(book);
    for (const fresh of freshList) {
      nextIds.add(fresh.id);
      const prev = existingMap.get(fresh.id);
      if (prev && prev.textHash === fresh.textHash) {
        nextChunks.push({
          ...fresh,
          embedding: prev.embedding,
          embeddingModel: prev.embeddingModel,
        });
      } else {
        nextChunks.push(fresh);
        addedOrUpdatedIds.push(fresh.id);
      }
    }
  }

  const removedIds: string[] = [];
  for (const prev of existingChunks) {
    if (!nextIds.has(prev.id)) {
      removedIds.push(prev.id);
    }
  }

  return {
    chunks: nextChunks,
    addedOrUpdatedIds,
    removedIds,
  };
}

export function rebuildChunksForCatalog(books: readonly BookRecord[]): LibraryChunk[] {
  const out: LibraryChunk[] = [];
  for (const book of books) {
    out.push(...extractBookChunks(book));
  }
  return out;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function hydrateChunkEmbeddings(
  chunks: readonly LibraryChunk[],
  provider: EmbeddingProvider,
  batchSize = 24,
): Promise<{ chunks: LibraryChunk[]; updatedCount: number }> {
  const missingIndices: number[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (!chunks[i].embedding || chunks[i].embeddingModel !== provider.modelName) {
      missingIndices.push(i);
    }
  }
  if (missingIndices.length === 0) {
    return { chunks: [...chunks], updatedCount: 0 };
  }

  const next = [...chunks];
  let updatedCount = 0;
  for (let offset = 0; offset < missingIndices.length; offset += batchSize) {
    const slice = missingIndices.slice(offset, offset + batchSize);
    const texts = slice.map((idx) => next[idx].text);
    const vectors = await provider.embedTexts(texts);
    for (let j = 0; j < slice.length; j++) {
      const vec = vectors[j];
      if (Array.isArray(vec) && vec.length > 0) {
        const targetIdx = slice[j];
        next[targetIdx] = {
          ...next[targetIdx],
          embedding: vec,
          embeddingModel: provider.modelName,
        };
        updatedCount++;
      }
    }
  }

  return { chunks: next, updatedCount };
}
