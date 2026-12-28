import {
  BOOKCASE_CONFIGS,
  syncBookDerivedFields,
  type BookRecord,
  type BookcaseId,
  type ExtraBookcaseId,
} from './bookModel';
import { findOpenShelfSlot } from './bookOperations';
import {
  reconcileChunksForCatalog,
  type LibraryChunk,
} from './chunkIndex';
import type { QualityTier } from './sceneConfig';

export const LIBRARY_DB_NAME = 'ticha-citaren-db';
export const LIBRARY_SCHEMA_VERSION = 3;

export type InitializedMode = 'sample' | 'empty';

export interface LibrarySettingsRecord {
  audioEnabled: boolean;
  qualityTier: QualityTier;
}

export interface PersistedLibraryState {
  schemaVersion: number;
  initialized: boolean;
  initializedMode: InitializedMode;
  books: BookRecord[];
  extraBookcases: ExtraBookcaseId[];
  settings: LibrarySettingsRecord;
  updatedAt: string;
}

export interface PersistedLibraryLoadResult {
  state: PersistedLibraryState | null;
  covers: Map<string, Blob>;
  chunks: LibraryChunk[];
  storageMode: 'indexeddb' | 'memory';
  notice?: string;
}

export interface LibraryExportBundle {
  app: 'ticha-citaren';
  schemaVersion: number;
  exportedAt: string;
  extraBookcases: ExtraBookcaseId[];
  books: BookRecord[];
  covers: Record<string, string>;
}

export interface ValidatedImportPayload {
  bookCount: number;
  extraBookcases: ExtraBookcaseId[];
  books: BookRecord[];
  covers: Map<string, Blob>;
}

export interface StorageBackend {
  readState(): Promise<PersistedLibraryState | null>;
  writeState(state: PersistedLibraryState): Promise<void>;
  readAllCovers(): Promise<Map<string, Blob>>;
  putCover(bookId: string, blob: Blob): Promise<void>;
  deleteCover(bookId: string): Promise<void>;
  clearCovers(): Promise<void>;
  readAllChunks(): Promise<LibraryChunk[]>;
  replaceChunks(chunks: readonly LibraryChunk[]): Promise<void>;
  putChunks(chunks: readonly LibraryChunk[]): Promise<void>;
  deleteChunks(chunkIds: readonly string[]): Promise<void>;
}

export function createMemoryStorageBackend(initial?: {
  state?: PersistedLibraryState | null;
  covers?: Map<string, Blob>;
  chunks?: LibraryChunk[];
}): StorageBackend {
  let storedState: PersistedLibraryState | null = initial?.state ? structuredClone(initial.state) : null;
  const coverMap = new Map<string, Blob>(initial?.covers ? Array.from(initial.covers.entries()) : []);
  const chunkMap = new Map<string, LibraryChunk>((initial?.chunks ?? []).map((c) => [c.id, structuredClone(c)]));

  return {
    async readState() {
      return storedState ? structuredClone(storedState) : null;
    },
    async writeState(state) {
      storedState = structuredClone(state);
    },
    async readAllCovers() {
      return new Map(coverMap);
    },
    async putCover(bookId, blob) {
      coverMap.set(bookId, blob);
    },
    async deleteCover(bookId) {
      coverMap.delete(bookId);
    },
    async clearCovers() {
      coverMap.clear();
    },
    async readAllChunks() {
      return Array.from(chunkMap.values()).map((c) => structuredClone(c));
    },
    async replaceChunks(chunks) {
      chunkMap.clear();
      for (const ch of chunks) chunkMap.set(ch.id, structuredClone(ch));
    },
    async putChunks(chunks) {
      for (const ch of chunks) chunkMap.set(ch.id, structuredClone(ch));
    },
    async deleteChunks(chunkIds) {
      for (const id of chunkIds) chunkMap.delete(id);
    },
  };
}

/**
 * Migrates v1/v2 persisted states cleanly forward to v3 without losing any user data.
 */
export function migratePersistedState(raw: unknown): PersistedLibraryState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<PersistedLibraryState>;
  if (!Array.isArray(obj.books)) return null;

  const extraBookcases: ExtraBookcaseId[] = Array.isArray(obj.extraBookcases)
    ? obj.extraBookcases.filter((id): id is ExtraBookcaseId => id === 'extra-1' || id === 'extra-2')
    : [];

  const books: BookRecord[] = obj.books
    .filter((b): b is BookRecord => Boolean(b && typeof b === 'object' && typeof b.id === 'string' && typeof b.title === 'string'))
    .map((b) =>
      syncBookDerivedFields({
        ...b,
        hasCustomCover: Boolean(b.hasCustomCover),
        coverUrl: undefined,
        placement: {
          bookcaseId: (['left', 'right', 'extra-1', 'extra-2'].includes(b.placement?.bookcaseId)
            ? b.placement.bookcaseId
            : 'left') as BookcaseId,
          bayIndex: typeof b.placement?.bayIndex === 'number' ? b.placement.bayIndex : 0,
          shelfIndex: typeof b.placement?.shelfIndex === 'number' ? b.placement.shelfIndex : 0,
          order: typeof b.placement?.order === 'number' ? b.placement.order : 0,
          mode: b.placement?.mode ?? 'standing',
        },
      }),
    );

  return {
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    initialized: obj.initialized ?? true,
    initializedMode: obj.initializedMode === 'empty' ? 'empty' : 'sample',
    books,
    extraBookcases,
    settings: {
      audioEnabled: Boolean(obj.settings?.audioEnabled),
      qualityTier: obj.settings?.qualityTier === 'eco' ? 'eco' : 'high',
    },
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB nie je dostupné'));
      return;
    }
    const req = window.indexedDB.open(LIBRARY_DB_NAME, LIBRARY_SCHEMA_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const oldVersion = ev.oldVersion || 0;
      if (oldVersion < 1 && !db.objectStoreNames.contains('state')) {
        db.createObjectStore('state');
      }
      if (oldVersion < 2 && !db.objectStoreNames.contains('covers')) {
        db.createObjectStore('covers');
      }
      if (oldVersion < 3 && !db.objectStoreNames.contains('chunks')) {
        const store = db.createObjectStore('chunks', { keyPath: 'id' });
        store.createIndex('bookId', 'bookId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Nepodarilo sa otvoriť databázu'));
  });
}

function createIndexedDbBackend(db: IDBDatabase): StorageBackend {
  return {
    readState() {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('state', 'readonly');
        const req = tx.objectStore('state').get('library-main');
        req.onsuccess = () => resolve(migratePersistedState(req.result));
        req.onerror = () => reject(req.error);
      });
    },
    writeState(state) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('state', 'readwrite');
        tx.objectStore('state').put(state, 'library-main');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    readAllCovers() {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readonly');
        const store = tx.objectStore('covers');
        const result = new Map<string, Blob>();
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            if (typeof cursor.key === 'string' && cursor.value instanceof Blob) {
              result.set(cursor.key, cursor.value);
            }
            cursor.continue();
          } else {
            resolve(result);
          }
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      });
    },
    putCover(bookId, blob) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readwrite');
        tx.objectStore('covers').put(blob, bookId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    deleteCover(bookId) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readwrite');
        tx.objectStore('covers').delete(bookId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    clearCovers() {
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readwrite');
        tx.objectStore('covers').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    readAllChunks() {
      return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains('chunks')) {
          resolve([]);
          return;
        }
        const tx = db.transaction('chunks', 'readonly');
        const req = tx.objectStore('chunks').getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as LibraryChunk[]) : []);
        req.onerror = () => reject(req.error);
      });
    },
    replaceChunks(chunks) {
      return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains('chunks')) {
          resolve();
          return;
        }
        const tx = db.transaction('chunks', 'readwrite');
        const store = tx.objectStore('chunks');
        store.clear();
        for (const ch of chunks) store.put(ch);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    putChunks(chunks) {
      return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains('chunks') || chunks.length === 0) {
          resolve();
          return;
        }
        const tx = db.transaction('chunks', 'readwrite');
        const store = tx.objectStore('chunks');
        for (const ch of chunks) store.put(ch);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    deleteChunks(chunkIds) {
      return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains('chunks') || chunkIds.length === 0) {
          resolve();
          return;
        }
        const tx = db.transaction('chunks', 'readwrite');
        const store = tx.objectStore('chunks');
        for (const id of chunkIds) store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}

export class LibraryStorageClient {
  private backend: StorageBackend;
  private storageMode: 'indexeddb' | 'memory';
  private notice?: string;

  constructor(backend: StorageBackend, storageMode: 'indexeddb' | 'memory' = 'indexeddb', notice?: string) {
    this.backend = backend;
    this.storageMode = storageMode;
    this.notice = notice;
  }

  static async create(): Promise<LibraryStorageClient> {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => {});
      }
      const db = await openLibraryDb();
      return new LibraryStorageClient(createIndexedDbBackend(db), 'indexeddb');
    } catch {
      return new LibraryStorageClient(
        createMemoryStorageBackend(),
        'memory',
        'Prehliadač nedovolil trvalé úložisko (IndexedDB). Zmeny platia len počas otvorenia stránky — môžeš si ich stiahnuť cez Export.',
      );
    }
  }

  getStorageMode(): 'indexeddb' | 'memory' {
    return this.storageMode;
  }

  getNotice(): string | undefined {
    return this.notice;
  }

  async load(): Promise<PersistedLibraryLoadResult> {
    try {
      const [rawState, covers, chunks] = await Promise.all([
        this.backend.readState(),
        this.backend.readAllCovers(),
        this.backend.readAllChunks(),
      ]);
      const state = rawState ? migratePersistedState(rawState) : null;
      return {
        state,
        covers,
        chunks,
        storageMode: this.storageMode,
        notice: this.notice,
      };
    } catch {
      return {
        state: null,
        covers: new Map(),
        chunks: [],
        storageMode: 'memory',
        notice: 'Nepodarilo sa načítať uloženú zbierku. Používa sa dočasná pamäť.',
      };
    }
  }

  async saveState(state: PersistedLibraryState): Promise<boolean> {
    try {
      const sanitizedBooks = state.books.map((b) => ({ ...b, coverUrl: undefined }));
      await this.backend.writeState({
        ...state,
        schemaVersion: LIBRARY_SCHEMA_VERSION,
        books: sanitizedBooks,
        updatedAt: new Date().toISOString(),
      });
      return true;
    } catch {
      return false;
    }
  }

  async syncChunksIncremental(
    books: readonly BookRecord[],
    existingChunks: readonly LibraryChunk[],
  ): Promise<LibraryChunk[]> {
    const rec = reconcileChunksForCatalog(books, existingChunks);
    try {
      if (rec.addedOrUpdatedIds.length > 0) {
        const idSet = new Set(rec.addedOrUpdatedIds);
        const toPut = rec.chunks.filter((c) => idSet.has(c.id));
        await this.backend.putChunks(toPut);
      }
      if (rec.removedIds.length > 0) {
        await this.backend.deleteChunks(rec.removedIds);
      }
    } catch {
      // Non-fatal chunk persistence fallback
    }
    return rec.chunks;
  }

  async replaceAllChunks(chunks: readonly LibraryChunk[]): Promise<void> {
    try {
      await this.backend.replaceChunks(chunks);
    } catch {
      // Non-fatal
    }
  }

  async saveCover(bookId: string, blob: Blob | null): Promise<void> {
    try {
      if (blob) {
        await this.backend.putCover(bookId, blob);
      } else {
        await this.backend.deleteCover(bookId);
      }
    } catch {
      // Non-fatal fallback
    }
  }

  async replaceCovers(covers: ReadonlyMap<string, Blob>): Promise<void> {
    try {
      await this.backend.clearCovers();
      for (const [id, blob] of covers) {
        await this.backend.putCover(id, blob);
      }
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  const buf = Buffer.from(await blob.arrayBuffer());
  const mime = blob.type || 'image/webp';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/i.exec(dataUrl.trim());
  if (!match) throw new Error('Neplatný formát obálky');
  const mime = match[1] || 'image/webp';
  const isBase64 = Boolean(match[2]);
  const dataPart = match[3] ?? '';
  if (isBase64) {
    if (typeof atob === 'function') {
      const bin = atob(dataPart);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([Buffer.from(dataPart, 'base64')], { type: mime });
  }
  return new Blob([decodeURIComponent(dataPart)], { type: mime });
}

export async function buildExportBundleJson(
  books: readonly BookRecord[],
  extraBookcases: readonly ExtraBookcaseId[],
  covers: ReadonlyMap<string, Blob>,
): Promise<string> {
  const serializedCovers: Record<string, string> = {};
  for (const b of books) {
    const blob = covers.get(b.id);
    if (blob) {
      serializedCovers[b.id] = await blobToDataUrl(blob);
    }
  }

  const payload: LibraryExportBundle = {
    app: 'ticha-citaren',
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    extraBookcases: [...extraBookcases],
    books: books.map((b) => ({
      ...b,
      coverUrl: undefined,
      hasCustomCover: Boolean(serializedCovers[b.id]),
    })),
    covers: serializedCovers,
  };

  return JSON.stringify(payload, null, 2);
}

function isValidBookShape(raw: unknown): raw is BookRecord {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Partial<BookRecord>;
  if (typeof b.id !== 'string' || !b.id.trim()) return false;
  if (typeof b.title !== 'string' || !b.title.trim()) return false;
  if (b.author !== undefined && typeof b.author !== 'string') return false;
  if (!b.dimensions || typeof b.dimensions.thickness !== 'number' || typeof b.dimensions.height !== 'number' || typeof b.dimensions.depth !== 'number') {
    return false;
  }
  if (!b.binding || typeof b.binding.color !== 'string') return false;
  if (!b.placement || !BOOKCASE_CONFIGS[b.placement.bookcaseId]) return false;
  if (typeof b.placement.bayIndex !== 'number' || typeof b.placement.shelfIndex !== 'number') return false;
  return true;
}

export async function parseAndValidateImportBundle(rawJson: string): Promise<ValidatedImportPayload> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Súbor nie je platný JSON. Aktuálna zbierka zostala nedotknutá.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Neplatná štruktúra zálohy. Aktuálna zbierka zostala nedotknutá.');
  }

  const obj = parsed as Partial<LibraryExportBundle>;
  if (obj.app !== 'ticha-citaren') {
    throw new Error('Tento súbor nepatrí aplikácii Tichá čitáreň.');
  }
  if (!Array.isArray(obj.books)) {
    throw new Error('V zálohe chýba zoznam kníh.');
  }

  const validatedBooks: BookRecord[] = [];
  for (let i = 0; i < obj.books.length; i++) {
    const entry = obj.books[i];
    if (!isValidBookShape(entry)) {
      throw new Error(`Poškodený záznam knihy na pozícii ${i + 1}. Import bol zrušený bez straty údajov.`);
    }
    validatedBooks.push(
      syncBookDerivedFields({
        ...entry,
        coverUrl: undefined,
        placement: { ...entry.placement },
        binding: { ...entry.binding },
        dimensions: { ...entry.dimensions },
      }),
    );
  }

  const covers = new Map<string, Blob>();
  if (obj.covers && typeof obj.covers === 'object') {
    for (const [id, dataUrl] of Object.entries(obj.covers)) {
      if (typeof dataUrl !== 'string') {
        throw new Error('Poškodené dáta obálky v zálohe.');
      }
      covers.set(id, await dataUrlToBlob(dataUrl));
    }
  }

  const extraBookcases: ExtraBookcaseId[] = Array.isArray(obj.extraBookcases)
    ? obj.extraBookcases.filter((id): id is ExtraBookcaseId => id === 'extra-1' || id === 'extra-2')
    : [];

  return {
    bookCount: validatedBooks.length,
    extraBookcases,
    books: validatedBooks,
    covers,
  };
}

export function applyImportBundle(params: {
  mode: 'replace' | 'merge';
  imported: ValidatedImportPayload;
  currentBooks: readonly BookRecord[];
  currentExtraBookcases: readonly ExtraBookcaseId[];
  currentCovers: ReadonlyMap<string, Blob>;
}): {
  books: BookRecord[];
  extraBookcases: ExtraBookcaseId[];
  covers: Map<string, Blob>;
  addedCount: number;
  skippedCount: number;
} {
  const { mode, imported, currentBooks, currentExtraBookcases, currentCovers } = params;

  if (mode === 'replace') {
    const neededExtra = new Set<ExtraBookcaseId>(imported.extraBookcases);
    for (const b of imported.books) {
      if (b.placement.bookcaseId === 'extra-1' || b.placement.bookcaseId === 'extra-2') {
        neededExtra.add(b.placement.bookcaseId);
      }
    }
    return {
      books: imported.books.map((b) => ({ ...b, placement: { ...b.placement } })),
      extraBookcases: Array.from(neededExtra),
      covers: new Map(imported.covers),
      addedCount: imported.books.length,
      skippedCount: 0,
    };
  }

  const mergedBooks = currentBooks.map((b) => ({ ...b, placement: { ...b.placement } }));
  const mergedCovers = new Map(currentCovers);
  const activeSet = new Set<ExtraBookcaseId>(currentExtraBookcases);
  const existingIds = new Set(mergedBooks.map((b) => b.id));

  let addedCount = 0;
  let skippedCount = 0;

  for (const imp of imported.books) {
    let activeList: BookcaseId[] = ['left', 'right', ...activeSet];
    let slot = findOpenShelfSlot(mergedBooks, imp.dimensions, activeList);
    if (!slot && !activeSet.has('extra-1')) {
      activeSet.add('extra-1');
      activeList = ['left', 'right', ...activeSet];
      slot = findOpenShelfSlot(mergedBooks, imp.dimensions, activeList);
    }
    if (!slot && !activeSet.has('extra-2')) {
      activeSet.add('extra-2');
      activeList = ['left', 'right', ...activeSet];
      slot = findOpenShelfSlot(mergedBooks, imp.dimensions, activeList);
    }
    if (!slot) {
      skippedCount++;
      continue;
    }

    let nextId = imp.id;
    while (existingIds.has(nextId)) {
      nextId = `${imp.id}-${Math.random().toString(36).slice(2, 6)}`;
    }
    existingIds.add(nextId);

    const coverBlob = imported.covers.get(imp.id);
    if (coverBlob) {
      mergedCovers.set(nextId, coverBlob);
    }

    mergedBooks.push({
      ...imp,
      id: nextId,
      hasCustomCover: Boolean(coverBlob),
      placement: {
        bookcaseId: slot.shelf.bookcaseId,
        bayIndex: slot.shelf.bayIndex,
        shelfIndex: slot.shelf.shelfIndex,
        order: slot.order,
        mode: imp.placement.mode === 'stacked' ? 'standing' : imp.placement.mode,
      },
    });
    addedCount++;
  }

  return {
    books: mergedBooks,
    extraBookcases: Array.from(activeSet),
    covers: mergedCovers,
    addedCount,
    skippedCount,
  };
}
