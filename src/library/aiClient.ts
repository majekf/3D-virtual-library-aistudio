import type { BookNoteKind, BookRecord } from './bookModel';
import type { EmbeddingProvider, LibraryChunk } from './chunkIndex';
import { generateProceduralCoverBlob } from './bookTextures';
import { answerLibraryQuestionOffline, type LibraryAskResult } from './searchEngine';

export interface AiClientStatus {
  provider: string;
  model: string;
  embeddingModel: string;
  imageModel: string;
  hasChatModel: boolean;
  hasEmbeddings: boolean;
  hasImageGeneration: boolean;
  offlineFallbackReady: boolean;
}

export interface BookLookupResponse {
  ok: boolean;
  source: 'open-library' | 'ai' | 'offline';
  sourceUrl?: string;
  model?: string;
  proposal: {
    title?: string;
    authors?: string[];
    writtenDateRaw?: string;
    isbn?: string;
    genre?: string;
    language?: string;
    description?: string;
    tags?: string[];
  };
  notice?: string;
}

export interface SuggestContentResponse {
  ok: boolean;
  source: 'ai' | 'offline-template';
  model?: string;
  summary: string;
  chapters: Array<{ title: string; text: string }>;
  notice?: string;
}

export interface HelpNoteResponse {
  ok: boolean;
  source: 'ai' | 'offline-template';
  model?: string;
  cleanedTitle?: string;
  cleanedText: string;
  suggestedTags: string[];
  suggestedKind: BookNoteKind;
  notice?: string;
}

async function fetchJsonWithTimeout<T>(url: string, init: RequestInit, timeoutMs = 6000): Promise<T> {
  const ctrl = new AbortController();
  const id = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(id);
  }
}

export async function fetchAiStatus(): Promise<AiClientStatus> {
  try {
    return await fetchJsonWithTimeout<AiClientStatus>('/api/ai/status', { method: 'GET' }, 2500);
  } catch {
    return {
      provider: 'offline',
      model: '',
      embeddingModel: '',
      imageModel: '',
      hasChatModel: false,
      hasEmbeddings: false,
      hasImageGeneration: false,
      offlineFallbackReady: true,
    };
  }
}

export async function requestBookLookup(params: {
  title: string;
  authors?: string[];
  isbn?: string;
}): Promise<BookLookupResponse> {
  try {
    return await fetchJsonWithTimeout<BookLookupResponse>(
      '/api/ai/lookup-book',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      7500,
    );
  } catch {
    return {
      ok: true,
      source: 'offline',
      proposal: {
        title: params.title,
        authors: params.authors ?? [],
        isbn: params.isbn,
      },
      notice: 'Serverová pomoc nie je dostupná — údaje môžeš pokojne zapísať ručne.',
    };
  }
}

export async function requestSuggestContent(params: {
  title: string;
  authors?: string[];
  description?: string;
  genre?: string;
}): Promise<SuggestContentResponse> {
  try {
    return await fetchJsonWithTimeout<SuggestContentResponse>(
      '/api/ai/suggest-content',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      9000,
    );
  } catch {
    return {
      ok: true,
      source: 'offline-template',
      summary: params.description?.trim() || `Osobný prehľad ku knihe „${params.title}“.`,
      chapters: [
        { title: 'Hlavná téma', text: `Základné myšlienky a prostredie diela „${params.title}“.` },
        { title: 'Postavy a motívy', text: 'Čo v texte najviac vyniká a stojí za zapamätanie?' },
      ],
      notice: 'Lokálny náčrt osnovy bez pripojenia.',
    };
  }
}

export async function requestHelpNote(params: {
  bookTitle: string;
  noteTitle?: string;
  noteText: string;
  noteKind?: BookNoteKind;
}): Promise<HelpNoteResponse> {
  try {
    return await fetchJsonWithTimeout<HelpNoteResponse>(
      '/api/ai/help-note',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      7000,
    );
  } catch {
    const trimmed = params.noteText.trim();
    return {
      ok: true,
      source: 'offline-template',
      cleanedTitle: params.noteTitle,
      cleanedText: trimmed ? trimmed[0].toUpperCase() + trimmed.slice(1) : trimmed,
      suggestedTags: [],
      suggestedKind: params.noteKind ?? 'thought',
      notice: 'Poznámka upravená lokálne.',
    };
  }
}

export async function requestGenerateCoverBlob(params: {
  title: string;
  author?: string;
  genre?: string;
  baseColor?: string;
  accentColor?: string;
}): Promise<{ blob: Blob; source: 'ai' | 'procedural'; notice?: string }> {
  try {
    const res = await fetchJsonWithTimeout<{
      ok: boolean;
      proceduralFallback?: boolean;
      dataUrl?: string;
      notice?: string;
    }>(
      '/api/ai/generate-cover',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      12000,
    );
    if (!res.proceduralFallback && res.dataUrl) {
      const resp = await fetch(res.dataUrl);
      const blob = await resp.blob();
      return { blob, source: 'ai', notice: 'Obálka vygenerovaná cez AI model.' };
    }
  } catch {
    // Fallback to procedural canvas cover below
  }

  const blob = await generateProceduralCoverBlob(params);
  return {
    blob,
    source: 'procedural',
    notice: 'Obálka vytvorená lokálne v štýle starej viazačskej dielne.',
  };
}

export async function requestAskLibrary(params: {
  question: string;
  books: readonly BookRecord[];
  chunks: readonly LibraryChunk[];
}): Promise<LibraryAskResult> {
  try {
    return await fetchJsonWithTimeout<LibraryAskResult>(
      '/api/ai/ask',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: params.question,
          books: params.books.map((b) => ({
            id: b.id,
            title: b.title,
            authors: b.authors,
            author: b.author,
            description: b.description,
            genre: b.genre,
            tags: b.tags,
            notes: b.notes,
            content: b.content,
            writtenDate: b.writtenDate,
            year: b.year,
            readingStatus: b.readingStatus,
            readHistory: b.readHistory,
          })),
          chunks: params.chunks.map((c) => ({
            id: c.id,
            bookId: c.bookId,
            bookTitle: c.bookTitle,
            bookAuthor: c.bookAuthor,
            sourceKind: c.sourceKind,
            sourceRefId: c.sourceRefId,
            sourceLabel: c.sourceLabel,
            text: c.text,
            textHash: c.textHash,
            updatedAt: c.updatedAt,
          })),
        }),
      },
      12000,
    );
  } catch {
    return answerLibraryQuestionOffline(params.books, params.chunks, params.question);
  }
}

export function createServerEmbeddingProvider(modelName: string): EmbeddingProvider {
  return {
    modelName,
    async embedTexts(texts: string[]) {
      const res = await fetchJsonWithTimeout<{ embeddings?: number[][] }>(
        '/api/ai/embed',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts }),
        },
        10000,
      );
      return res.embeddings ?? [];
    },
  };
}
