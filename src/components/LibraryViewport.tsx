import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  BookText,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  Library,
  MoveHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getCameraPreset,
  getVisibleCameraPresets,
  type CameraPresetId,
  type QualityTier,
} from '../library/sceneConfig';
import { LibraryScene } from '../library/LibraryScene';
import { LibraryAudio } from '../library/audio';
import type { ActiveBookInfo, BookHoverTooltip } from '../library/bookInteraction';
import {
  getBookcaseLabel,
  type BookNoteKind,
  type BookRecord,
  type BookcaseId,
  type ExtraBookcaseId,
} from '../library/bookModel';
import {
  addBookToCatalog,
  addQuickNoteToBook,
  canRemoveExtraBookcase,
  deleteBookFromCatalog,
  getLibraryOccupancy,
  sortLibraryBooks,
  updateBookInCatalog,
  type BookDraftInput,
  type SortCriteria,
  type SortScope,
} from '../library/bookOperations';
import { rebuildChunksForCatalog, type LibraryChunk } from '../library/chunkIndex';
import { buildLibraryExportZip } from '../library/exportZip';
import {
  LIBRARY_SCHEMA_VERSION,
  LibraryStorageClient,
  applyImportBundle,
  buildExportBundleJson,
  type InitializedMode,
  type ValidatedImportPayload,
} from '../library/libraryStorage';
import { FirstRunModal } from './FirstRunModal';
import { BookFormModal } from './BookFormModal';
import { CalmReaderModal } from './CalmReaderModal';
import { LibraryCatalogModal } from './LibraryCatalogModal';
import { TransferAndShelvesModal } from './TransferAndShelvesModal';

const IDLE_HIDE_MS = 4500;
const UNDO_TOAST_MS = 12000;

interface ToastState {
  message: string;
  tone: 'info' | 'warning';
  actionLabel?: string;
  onAction?: () => void;
}

interface UndoSnapshot {
  kind: 'delete' | 'sort';
  label: string;
  prevBooks: BookRecord[];
  prevExtraBookcases: ExtraBookcaseId[];
  restoredCover?: { bookId: string; blob: Blob };
}

export function LibraryViewport() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LibraryScene | null>(null);
  const audioRef = useRef<LibraryAudio | null>(null);
  const storageRef = useRef<LibraryStorageClient | null>(null);
  const coversRef = useRef<Map<string, Blob>>(new Map());
  const idleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const initializedDoneRef = useRef(false);

  const [activePreset, setActivePreset] = useState<CameraPresetId>('hero');
  const [dockOpen, setDockOpen] = useState(true);
  const [uiVisible, setUiVisible] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [quality, setQuality] = useState<QualityTier>('high');
  const [contextLost, setContextLost] = useState(false);
  const [ready, setReady] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Rozsviecujem čitáreň...');
  const [loadingProgress, setLoadingProgress] = useState(0.08);
  const [showFps, setShowFps] = useState(false);
  const [fpsValue, setFpsValue] = useState<number | null>(null);

  // Phase 2, 3 & v3 library state
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [chunks, setChunks] = useState<LibraryChunk[]>([]);
  const chunksRef = useRef<LibraryChunk[]>([]);
  const [extraBookcases, setExtraBookcases] = useState<ExtraBookcaseId[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [initializedMode, setInitializedMode] = useState<InitializedMode>('sample');
  const [storageNotice, setStorageNotice] = useState<string | undefined>(undefined);

  const [hoverTooltip, setHoverTooltip] = useState<BookHoverTooltip | null>(null);
  const [activeBook, setActiveBook] = useState<ActiveBookInfo | null>(null);
  const [confirmBarDelete, setConfirmBarDelete] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [lowSpaceDismissed, setLowSpaceDismissed] = useState(false);

  // Modals
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const [bookFormState, setBookFormState] = useState<{ open: boolean; mode: 'add' | 'edit'; book: BookRecord | null }>({
    open: false,
    mode: 'add',
    book: null,
  });
  const [calmReaderState, setCalmReaderState] = useState<{
    open: boolean;
    bookId: string | null;
    highlightNoteId?: string;
    highlightChapterId?: string;
    initialOpenQuickNote?: boolean;
  }>({ open: false, bookId: null });
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const activeBookcases: BookcaseId[] = useMemo(
    () => ['left', 'right', ...extraBookcases],
    [extraBookcases],
  );
  const visiblePresets = useMemo(
    () => getVisibleCameraPresets(extraBookcases),
    [extraBookcases],
  );
  const presetMeta = getCameraPreset(activePreset);
  const occupancy = useMemo(
    () => getLibraryOccupancy(books, activeBookcases),
    [books, activeBookcases],
  );

  const anyModalOpen =
    firstRunOpen || bookFormState.open || calmReaderState.open || catalogOpen || transferOpen || helpOpen;

  const showToast = useCallback(
    (
      message: string,
      tone: 'info' | 'warning' = 'info',
      options?: { durationMs?: number; actionLabel?: string; onAction?: () => void },
    ) => {
      setToast({
        message,
        tone,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, options?.durationMs ?? 3800);
    },
    [],
  );

  const pokeActivity = useCallback(() => {
    setUiVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setUiVisible(false);
    }, IDLE_HIDE_MS);
  }, []);

  const persistCurrentState = useCallback(
    (
      nextBooks: BookRecord[],
      nextExtras: ExtraBookcaseId[],
      nextInitialized: boolean,
      nextMode: InitializedMode,
      nextAudio: boolean,
      nextQuality: QualityTier,
    ) => {
      if (!storageRef.current || !nextInitialized) return;
      void storageRef.current.saveState({
        schemaVersion: LIBRARY_SCHEMA_VERSION,
        initialized: nextInitialized,
        initializedMode: nextMode,
        books: nextBooks,
        extraBookcases: nextExtras,
        settings: {
          audioEnabled: nextAudio,
          qualityTier: nextQuality,
        },
        updatedAt: new Date().toISOString(),
      });
      void storageRef.current.syncChunksIncremental(nextBooks, chunksRef.current).then((updated) => {
        chunksRef.current = updated;
        setChunks(updated);
      });
    },
    [],
  );

  // Initialize IndexedDB storage alongside 3D scene
  const loadedStorageRef = useRef<Awaited<ReturnType<LibraryStorageClient['load']>> | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const client = await LibraryStorageClient.create();
      if (!active) return;
      storageRef.current = client;
      const loaded = await client.load();
      if (!active) return;
      coversRef.current = new Map(loaded.covers);
      loadedStorageRef.current = loaded;
      if (loaded.notice) {
        setStorageNotice(loaded.notice);
      }
      setStorageReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Initialize 3D WebGL scene
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let timerId = 0;

    rafId = requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        if (disposed) return;
        const audio = new LibraryAudio();
        audioRef.current = audio;

        const engine = new LibraryScene(mount, 'high', {
          onProgress: (label, pct) => {
            setLoadingLabel(label);
            if (typeof pct === 'number') setLoadingProgress(pct);
          },
          onPresetChanged: (id) => setActivePreset(id),
          onQualityChanged: (tier) => setQuality(tier),
          onFpsUpdate: (fps) => setFpsValue(fps),
          onWebGLContextLost: () => setContextLost(true),
          onBookHoverChanged: (tip) => setHoverTooltip(tip),
          onBookActiveChanged: (info) => {
            setConfirmBarDelete(false);
            setActiveBook(info);
          },
          onCatalogChanged: (updatedBooks) => {
            setBooks(updatedBooks);
          },
          getCoverBlob: (bookId) => coversRef.current.get(bookId),
          onToast: (msg, tone) => showToast(msg, tone),
          onReady: () => {
            setLoadingProgress(1);
            setReady(true);
            pokeActivity();
          },
        });
        engine.setAudio(audio);
        sceneRef.current = engine;
      }, 24);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, [pokeActivity, showToast]);

  // Synchronize loaded IndexedDB state once both WebGL scene & storage are ready
  useEffect(() => {
    if (!ready || !storageReady || initializedDoneRef.current) return;
    const engine = sceneRef.current;
    if (!engine) return;
    initializedDoneRef.current = true;

    const loaded = loadedStorageRef.current;
    const saved = loaded?.state;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    if (saved && saved.initialized) {
      chunksRef.current = loaded?.chunks ?? [];
      setChunks(chunksRef.current);
      setBooks(saved.books);
      setExtraBookcases(saved.extraBookcases);
      setInitialized(true);
      setInitializedMode(saved.initializedMode);
      setAudioEnabled(saved.settings.audioEnabled);
      audioRef.current?.setEnabled(saved.settings.audioEnabled);
      if (!engine.getIsSoftwareGl()) {
        setQuality(saved.settings.qualityTier);
        engine.setQualityTier(saved.settings.qualityTier);
      }
      engine.applyCatalogUpdate(saved.books, saved.extraBookcases, true);
    } else if (autostart) {
      const sampleBooks = engine.getInitialCatalog()?.books ?? engine.getCatalogBooks();
      setBooks(sampleBooks);
      setExtraBookcases([]);
      setInitialized(true);
      setInitializedMode('sample');
      persistCurrentState(sampleBooks, [], true, 'sample', false, quality);
    } else {
      const sampleBooks = engine.getInitialCatalog()?.books ?? engine.getCatalogBooks();
      setBooks(sampleBooks);
      setFirstRunOpen(true);
    }
  }, [ready, storageReady, persistCurrentState, quality]);

  // Auto-save state on every mutation after initialization
  useEffect(() => {
    if (!initialized) return;
    persistCurrentState(books, extraBookcases, initialized, initializedMode, audioEnabled, quality);
  }, [books, extraBookcases, initialized, initializedMode, audioEnabled, quality, persistCurrentState]);

  const applyCatalogState = useCallback(
    (nextBooks: BookRecord[], nextExtras: ExtraBookcaseId[], refreshAtlas = true) => {
      setBooks(nextBooks);
      setExtraBookcases(nextExtras);
      sceneRef.current?.applyCatalogUpdate(nextBooks, nextExtras, refreshAtlas);
    },
    [],
  );

  const handleRestoreUndo = useCallback(
    (snap: UndoSnapshot | null = undoSnapshot) => {
      if (!snap) return;
      if (snap.restoredCover) {
        coversRef.current.set(snap.restoredCover.bookId, snap.restoredCover.blob);
        void storageRef.current?.saveCover(snap.restoredCover.bookId, snap.restoredCover.blob);
      }
      applyCatalogState(snap.prevBooks, snap.prevExtraBookcases, true);
      setUndoSnapshot(null);
      showToast('Zmena bola vrátená späť.');
    },
    [undoSnapshot, applyCatalogState, showToast],
  );

  const handleAddExtraBookcase = useCallback(
    (id: ExtraBookcaseId): ExtraBookcaseId[] => {
      if (extraBookcases.includes(id)) return extraBookcases;
      const next = [...extraBookcases, id];
      setExtraBookcases(next);
      sceneRef.current?.addExtraBookcase(id);
      setLowSpaceDismissed(false);
      showToast(`${id === 'extra-1' ? 'Knižnica 3' : 'Knižnica 4'} bola postavená k voľnej stene.`);
      return next;
    },
    [extraBookcases, showToast],
  );

  const handleRemoveExtraBookcase = useCallback(
    (id: ExtraBookcaseId) => {
      if (!canRemoveExtraBookcase(books, id)) {
        showToast('Najprv prelož knihy z tejto knižnice na iné police.', 'warning');
        return;
      }
      const next = extraBookcases.filter((x) => x !== id);
      setExtraBookcases(next);
      sceneRef.current?.removeExtraBookcase(id);
      if (activePreset === id) {
        setActivePreset('hero');
        sceneRef.current?.goToPreset('hero');
      }
      showToast('Prázdna knižnica bola odstránená.');
    },
    [books, extraBookcases, activePreset, showToast],
  );

  const handleDeleteBook = useCallback(
    (bookId: string) => {
      const target = books.find((b) => b.id === bookId);
      if (!target) return;
      const oldBlob = coversRef.current.get(bookId);
      const snap: UndoSnapshot = {
        kind: 'delete',
        label: `Odstránená kniha „${target.title}“`,
        prevBooks: books,
        prevExtraBookcases: extraBookcases,
        ...(oldBlob ? { restoredCover: { bookId, blob: oldBlob } } : {}),
      };
      setUndoSnapshot(snap);

      if (activeBook?.id === bookId) {
        sceneRef.current?.returnActiveBook();
      }
      if (oldBlob) {
        coversRef.current.delete(bookId);
        void storageRef.current?.saveCover(bookId, null);
      }
      const res = deleteBookFromCatalog(books, bookId);
      applyCatalogState(res.books, extraBookcases, true);
      setConfirmBarDelete(false);

      showToast(`Kniha „${target.title}“ bola odstránená.`, 'info', {
        durationMs: UNDO_TOAST_MS,
        actionLabel: 'Vrátiť späť',
        onAction: () => handleRestoreUndo(snap),
      });
    },
    [books, extraBookcases, activeBook, applyCatalogState, showToast, handleRestoreUndo],
  );

  const handleSortBooks = useCallback(
    (criteria: SortCriteria, scope: SortScope) => {
      const snap: UndoSnapshot = {
        kind: 'sort',
        label: 'Zoradenie políc',
        prevBooks: books,
        prevExtraBookcases: extraBookcases,
      };
      setUndoSnapshot(snap);
      const res = sortLibraryBooks(books, criteria, scope, activeBookcases);
      applyCatalogState(res.books, extraBookcases, true);
      showToast('Police boli zoradené.', 'info', {
        durationMs: UNDO_TOAST_MS,
        actionLabel: 'Vrátiť späť',
        onAction: () => handleRestoreUndo(snap),
      });
    },
    [books, extraBookcases, activeBookcases, applyCatalogState, showToast, handleRestoreUndo],
  );

  const handleSubmitBookForm = useCallback(
    (draft: BookDraftInput, coverBlob: Blob | null, removeCover: boolean) => {
      if (bookFormState.mode === 'add') {
        const res = addBookToCatalog(books, draft, activeBookcases);
        if (!res.ok) {
          if (res.reason === 'full') {
            const nextSpot: ExtraBookcaseId | null = !extraBookcases.includes('extra-1')
              ? 'extra-1'
              : !extraBookcases.includes('extra-2')
                ? 'extra-2'
                : null;
            if (nextSpot) {
              showToast(res.error, 'warning', {
                durationMs: 9000,
                actionLabel: `Pridať ${nextSpot === 'extra-1' ? 'Knižnicu 3' : 'Knižnicu 4'}`,
                onAction: () => {
                  const nextExtras = handleAddExtraBookcase(nextSpot);
                  const retry = addBookToCatalog(books, draft, ['left', 'right', ...nextExtras]);
                  if (retry.ok) {
                    if (coverBlob && !removeCover) {
                      coversRef.current.set(retry.book.id, coverBlob);
                      void storageRef.current?.saveCover(retry.book.id, coverBlob);
                    }
                    applyCatalogState(retry.books, nextExtras, true);
                    setBookFormState({ open: false, mode: 'add', book: null });
                    sceneRef.current?.flyToBook(retry.book.id, false);
                  }
                },
              });
            } else {
              showToast(res.error, 'warning');
            }
          } else {
            showToast(res.error, 'warning');
          }
          return;
        }

        if (coverBlob && !removeCover) {
          coversRef.current.set(res.book.id, coverBlob);
          void storageRef.current?.saveCover(res.book.id, coverBlob);
        }
        applyCatalogState(res.books, extraBookcases, true);
        setBookFormState({ open: false, mode: 'add', book: null });
        sceneRef.current?.flyToBook(res.book.id, false);
        showToast(`„${res.book.title}“ pridaná na policu.`);
      } else if (bookFormState.book) {
        const targetId = bookFormState.book.id;
        const res = updateBookInCatalog(books, targetId, draft);
        if (!res.ok) {
          showToast(res.error, 'warning');
          return;
        }
        if (removeCover) {
          coversRef.current.delete(targetId);
          void storageRef.current?.saveCover(targetId, null);
        } else if (coverBlob) {
          coversRef.current.set(targetId, coverBlob);
          void storageRef.current?.saveCover(targetId, coverBlob);
        }
        const wasInspecting = activeBook?.id === targetId && (activeBook.mode === 'picked' || activeBook.mode === 'open');
        applyCatalogState(res.books, extraBookcases, true);
        setBookFormState({ open: false, mode: 'edit', book: null });
        if (wasInspecting) {
          sceneRef.current?.pickBook(targetId);
        }
        showToast(`Údaje knihy „${res.book.title}“ uložené.`);
      }
    },
    [
      bookFormState,
      books,
      activeBookcases,
      extraBookcases,
      activeBook,
      applyCatalogState,
      handleAddExtraBookcase,
      showToast,
    ],
  );

  const handleExportZip = useCallback(async () => {
    const zipBytes = await buildLibraryExportZip(books, extraBookcases, coversRef.current);
    const ab = zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ticha-citaren-zaloha-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exportovaných ${books.length} kníh do balíka ZIP.`);
  }, [books, extraBookcases, showToast]);

  const handleExportBackupJson = useCallback(async () => {
    const json = await buildExportBundleJson(books, extraBookcases, coversRef.current);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ticha-citaren-zaloha-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exportovaných ${books.length} kníh do súboru JSON.`);
  }, [books, extraBookcases, showToast]);

  const handleRebuildIndex = useCallback(async () => {
    const rebuilt = rebuildChunksForCatalog(books);
    chunksRef.current = rebuilt;
    setChunks(rebuilt);
    await storageRef.current?.replaceAllChunks(rebuilt);
    showToast(`Vyhľadávací index prepočítaný (${rebuilt.length} úryvkov).`);
  }, [books, showToast]);

  const handleAddQuickNote = useCallback(
    (
      bookId: string,
      noteInput: {
        title?: string;
        text: string;
        location?: string;
        tags?: string[];
        kind?: BookNoteKind;
      },
    ) => {
      const res = addQuickNoteToBook(books, bookId, noteInput);
      if (!res.ok) {
        showToast(res.error, 'warning');
        return;
      }
      const prevMode = activeBook?.id === bookId ? activeBook.mode : null;
      applyCatalogState(res.books, extraBookcases, false);
      if (prevMode === 'open') {
        sceneRef.current?.openBookDirectly(bookId);
      } else if (prevMode === 'picked') {
        sceneRef.current?.pickBook(bookId);
      }
      showToast('Poznámka pridaná do knihy.');
    },
    [books, extraBookcases, activeBook, applyCatalogState, showToast],
  );

  const handleApplyImport = useCallback(
    async (payload: ValidatedImportPayload, mode: 'replace' | 'merge') => {
      const applied = applyImportBundle({
        mode,
        imported: payload,
        currentBooks: books,
        currentExtraBookcases: extraBookcases,
        currentCovers: coversRef.current,
      });
      coversRef.current = applied.covers;
      await storageRef.current?.replaceCovers(applied.covers);
      setInitialized(true);
      applyCatalogState(applied.books, applied.extraBookcases, true);
      setTransferOpen(false);
      showToast(
        mode === 'replace'
          ? `Zbierka obnovená (${applied.books.length} kníh).`
          : `Pridaných ${applied.addedCount} kníh zo zálohy${applied.skippedCount > 0 ? `, nezmestilo sa ${applied.skippedCount}` : ''}.`,
      );
    },
    [books, extraBookcases, applyCatalogState, showToast],
  );

  // Global keyboard shortcuts (strictly ignored when typing inside form controls)
  useEffect(() => {
    const onPointer = () => pokeActivity();
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }

      pokeActivity();
      const key = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        if (!firstRunOpen) {
          setBookFormState((s) => ({ ...s, open: false }));
          setTransferOpen(false);
          setHelpOpen(false);
          setCatalogOpen((prev) => !prev);
        }
        return;
      }

      if (anyModalOpen) {
        if (helpOpen && e.key === 'Escape') {
          e.preventDefault();
          setHelpOpen(false);
        }
        return;
      }

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setCatalogOpen(true);
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        setBookFormState({ open: true, mode: 'add', book: null });
        return;
      }

      if (key === 'c' && activeBook && (activeBook.mode === 'picked' || activeBook.mode === 'open')) {
        e.preventDefault();
        setCalmReaderState({ open: true, bookId: activeBook.id });
        return;
      }

      // Phase 2 book keyboard controls (Arrow keys, Enter, P, Escape)
      if (sceneRef.current?.handleBookKeyDown(e.key)) {
        e.preventDefault();
        return;
      }

      const idx = Number(key) - 1;
      if (idx >= 0 && idx < visiblePresets.length) {
        sceneRef.current?.goToPreset(visiblePresets[idx].id);
        return;
      }
      if (key === 'h') {
        setDockOpen((prev) => !prev);
      } else if (key === 'f') {
        setShowFps((prev) => !prev);
      } else if (key === 'm') {
        setAudioEnabled((prev) => {
          const next = !prev;
          audioRef.current?.setEnabled(next);
          return next;
        });
      } else if (key === 'r') {
        sceneRef.current?.goToPreset('hero');
      }
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    window.addEventListener('wheel', onPointer, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('wheel', onPointer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pokeActivity, anyModalOpen, helpOpen, firstRunOpen, visiblePresets, activeBook]);

  const handleSelectPreset = (id: CameraPresetId) => {
    pokeActivity();
    sceneRef.current?.returnActiveBook();
    setActivePreset(id);
    sceneRef.current?.goToPreset(id);
  };

  const handleToggleAudio = () => {
    pokeActivity();
    setAudioEnabled((prev) => {
      const next = !prev;
      audioRef.current?.setEnabled(next);
      return next;
    });
  };

  const handleToggleQuality = () => {
    pokeActivity();
    setQuality((prev) => {
      const next: QualityTier = prev === 'high' ? 'eco' : 'high';
      sceneRef.current?.setQualityTier(next);
      return next;
    });
  };

  const showChrome = ready && uiVisible && dockOpen && !activeBook && !anyModalOpen;
  const showToggle = ready && uiVisible && !activeBook && !anyModalOpen;
  const showEmptyInvite = ready && initialized && books.length === 0 && !activeBook && !anyModalOpen;
  const showLowSpacePrompt =
    ready &&
    initialized &&
    books.length > 0 &&
    occupancy.shouldOfferExtraBookcase &&
    !lowSpaceDismissed &&
    !activeBook &&
    !anyModalOpen;

  const tipX = hoverTooltip
    ? Math.min(Math.max(16, hoverTooltip.x + 14), (typeof window !== 'undefined' ? window.innerWidth : 1280) - 260)
    : 0;
  const tipY = hoverTooltip
    ? Math.min(Math.max(16, hoverTooltip.y - 54), (typeof window !== 'undefined' ? window.innerHeight : 720) - 80)
    : 0;

  return (
    <main
      data-ready={ready ? 'true' : 'false'}
      data-preset={activePreset}
      data-book-mode={activeBook?.mode ?? 'idle'}
      data-book-count={books.length}
      className="relative w-full h-full overflow-hidden bg-[#0c0a08]"
    >
      {/* Isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="w-full h-full bg-[#0c0a08] cursor-grab active:cursor-grabbing"
        aria-label="Trojrozmerný pohľad do večernej čitárne"
      />

      {/* Quiet intro veil painted immediately before WebGL initialization */}
      <div
        aria-hidden={ready}
        className={`absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0c0a08] text-center px-6 transition-opacity duration-500 ${
          ready ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <h1 className="font-book text-3xl sm:text-4xl tracking-[0.03em] text-[#f0e5d2]">
          Tichá čitáreň
        </h1>
        <p className="font-book italic text-base text-[#cbb495] mt-2">
          Nadýchni sa. Chvíľu zostaň.
        </p>
        <div className="w-48 h-px bg-[#b58d46]/25 mt-7 overflow-hidden">
          <div
            className="h-full bg-[#d4a455] transition-all duration-300"
            style={{ width: `${Math.round(Math.max(6, Math.min(100, loadingProgress * 100)))}%` }}
          />
        </div>
        <p className="font-ui text-xs tracking-wide text-[#9f896c] mt-3">
          {loadingLabel}
        </p>
      </div>

      {/* Quiet book hover / keyboard selection tooltip */}
      {ready && hoverTooltip && !activeBook && !anyModalOpen && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-30 max-w-[240px] px-3 py-1.5 rounded-sm border border-[#b58d46]/35 shadow-xl"
          style={{
            left: `${tipX}px`,
            top: `${tipY}px`,
            backgroundColor: 'rgba(18, 13, 10, 0.90)',
          }}
        >
          <p className="font-book text-sm text-[#f4ead7] leading-snug">{hoverTooltip.title}</p>
          <p className="font-book italic text-xs text-[#c7b190] leading-tight mt-0.5">{hoverTooltip.author}</p>
        </div>
      )}

      {/* Quiet toast with optional Undo / Extra Bookcase action */}
      {toast && ready && (
        <div
          role="status"
          aria-live="polite"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`fixed top-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-2 rounded-sm border font-ui text-xs tracking-wide shadow-xl max-w-[92vw] ${
            toast.tone === 'warning'
              ? 'border-[#b8674b]/55 text-[#f4d7cb]'
              : 'border-[#b58d46]/40 text-[#efe2cb]'
          }`}
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.96)' }}
        >
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] text-[#18100a] font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f5e1b6]"
            >
              <Undo2 className="w-3 h-3" aria-hidden="true" />
              <span>{toast.actionLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Optional discreet FPS indicator toggled strictly with F key */}
      {showFps && ready && fpsValue !== null && (
        <div
          aria-live="off"
          className="pointer-events-none absolute top-4 right-5 z-30 px-2 py-0.5 rounded-sm font-ui text-[11px] tabular-nums text-[#d8c4a4] border border-[#b58d46]/25"
          style={{ backgroundColor: 'rgba(14, 11, 8, 0.72)' }}
        >
          {fpsValue} fps · {quality === 'high' ? 'Vysoká' : 'Úsporná'}
        </div>
      )}

      {/* Empty Library Invitation */}
      {showEmptyInvite && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed top-20 left-1/2 -translate-x-1/2 z-30 px-5 py-3.5 rounded-sm border border-[#b58d46]/35 shadow-2xl text-center max-w-[90vw]"
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.90)' }}
        >
          <p className="font-book text-lg text-[#f4ead7]">Tichá čitáreň čaká na prvý zväzok</p>
          <p className="font-book italic text-xs text-[#cbb595] mt-0.5">
            Police sú prázdne a pripravené pre tvoju osobnú zbierku.
          </p>
          <div className="flex items-center justify-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => setBookFormState({ open: true, mode: 'add', book: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f5e1b6]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pridať prvú knihu</span>
            </button>
          </div>
        </div>
      )}

      {/* Gentle low-space offer for extra bookcase */}
      {showLowSpacePrompt && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed top-5 right-5 z-30 flex items-center gap-2.5 px-3.5 py-2 rounded-sm border border-[#b58d46]/35 shadow-xl max-w-[90vw]"
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.92)' }}
        >
          <Library className="w-4 h-4 text-[#d4a85a] shrink-0" aria-hidden="true" />
          <span className="font-ui text-xs text-[#eadec7]">
            Police sú už takmer plné ({Math.round(occupancy.ratio * 100)} %).
          </span>
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            className="px-2.5 py-1 rounded-sm bg-[#c99b4f]/22 hover:bg-[#c99b4f]/35 border border-[#c99b4f]/50 font-ui text-[11px] text-[#f6ebd7] cursor-pointer whitespace-nowrap"
          >
            Pridať knižnicu
          </button>
          <button
            type="button"
            aria-label="Zavrieť upozornenie"
            onClick={() => setLowSpaceDismissed(true)}
            className="p-0.5 text-[#a99374] hover:text-[#f5ebd9] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quiet active-book action bar shown ONLY when inspecting, reading, or moving a book */}
      {ready && activeBook && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-sm border border-[#b58d46]/35 shadow-2xl max-w-[94vw]"
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.92)' }}
        >
          <div className="pr-2 mr-1 border-r border-[#b58d46]/25 text-left max-w-[200px] sm:max-w-[260px]">
            <p className="font-book text-sm text-[#f4ead7] leading-tight truncate">{activeBook.title}</p>
            <p className="font-book italic text-[11px] text-[#bfa989] leading-tight truncate">{activeBook.author}</p>
          </div>

          {activeBook.mode === 'picked' && (
            <>
              <button
                type="button"
                onClick={() => sceneRef.current?.openPickedBook()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#f6ebd7] bg-[#c99b4f]/22 border border-[#c99b4f]/50 hover:bg-[#c99b4f]/32 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Otvoriť</span>
              </button>
              <button
                type="button"
                onClick={() => sceneRef.current?.startBookMoveMode()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#d6c2a5] hover:text-[#f5ebd9] hover:bg-[#ffffff]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
              >
                <MoveHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preložiť</span>
              </button>
            </>
          )}

          {activeBook.mode === 'open' && (
            <>
              <button
                type="button"
                disabled={activeBook.spreadIndex <= 0}
                onClick={() => sceneRef.current?.flipBookPage(-1)}
                aria-label="Predošlá strana"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm font-ui text-xs text-[#e8d9bf] hover:bg-[#ffffff]/5 disabled:opacity-35 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Predošlá</span>
              </button>
              <span className="font-ui text-[11px] tabular-nums text-[#a99374] px-1">
                {activeBook.spreadIndex + 1} / {activeBook.totalSpreads}
              </span>
              <button
                type="button"
                disabled={activeBook.spreadIndex >= activeBook.totalSpreads - 1}
                onClick={() => sceneRef.current?.flipBookPage(1)}
                aria-label="Ďalšia strana"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm font-ui text-xs text-[#e8d9bf] hover:bg-[#ffffff]/5 disabled:opacity-35 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
              >
                <span>Ďalšia</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          {activeBook.mode === 'move-key' && activeBook.moveTarget && (
            <span className="font-ui text-xs text-[#e5cfa7] px-2">
              {getBookcaseLabel(activeBook.moveTarget.bookcaseId)} · oddiel {activeBook.moveTarget.bayIndex + 1} · polica {activeBook.moveTarget.shelfIndex + 1}
            </span>
          )}

          {(activeBook.mode === 'picked' || activeBook.mode === 'open') && (
            confirmBarDelete ? (
              <div className="flex items-center gap-1 px-2 py-1 rounded-sm border border-[#b8674b]/55 bg-[#3a1916]/65">
                <button
                  type="button"
                  onClick={() => handleDeleteBook(activeBook.id)}
                  className="px-2 py-0.5 rounded-sm bg-[#b85242] hover:bg-[#cc6150] font-ui text-[11px] text-[#fff4f0] cursor-pointer"
                >
                  Potvrdiť zmazanie
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBarDelete(false)}
                  className="px-2 py-0.5 rounded-sm font-ui text-[11px] text-[#d7c6ab] hover:bg-[#ffffff]/5 cursor-pointer"
                >
                  Zrušiť
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setCalmReaderState({ open: true, bookId: activeBook.id })}
                  title="Pokojný režim čítania (C)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#f6ebd7] bg-[#c99b4f]/16 border border-[#c99b4f]/40 hover:bg-[#c99b4f]/28 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
                >
                  <BookText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Čítať</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalmReaderState({
                      open: true,
                      bookId: activeBook.id,
                      initialOpenQuickNote: true,
                    })
                  }
                  title="Pridať rýchlu poznámku"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm font-ui text-xs text-[#e5cfa7] hover:text-[#f6ebd7] hover:bg-[#ffffff]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
                >
                  <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">+ Poznámka</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const found = books.find((b) => b.id === activeBook.id) ?? null;
                    if (found) setBookFormState({ open: true, mode: 'edit', book: found });
                  }}
                  aria-label="Upraviť údaje knihy"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm font-ui text-xs text-[#cbb595] hover:text-[#f6ebd7] hover:bg-[#ffffff]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Upraviť</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBarDelete(true)}
                  aria-label="Odstrániť knihu"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-sm font-ui text-xs text-[#cf9c8c] hover:text-[#f4c6b8] hover:bg-[#b85242]/15 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Zmazať</span>
                </button>
              </>
            )
          )}

          <button
            type="button"
            onClick={() => sceneRef.current?.returnActiveBook()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#c7b396] hover:text-[#f6ebd7] hover:bg-[#ffffff]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{activeBook.mode === 'move-key' ? 'Zrušiť' : 'Vrátiť'}</span>
          </button>
        </div>
      )}

      {/* First-Run welcome modal */}
      <FirstRunModal
        open={firstRunOpen}
        onChooseSample={() => {
          const sampleBooks = sceneRef.current?.getInitialCatalog()?.books ?? books;
          setBooks(sampleBooks);
          setExtraBookcases([]);
          setInitialized(true);
          setInitializedMode('sample');
          setFirstRunOpen(false);
          sceneRef.current?.applyCatalogUpdate(sampleBooks, [], true);
        }}
        onChooseEmpty={() => {
          setBooks([]);
          setExtraBookcases([]);
          setInitialized(true);
          setInitializedMode('empty');
          setFirstRunOpen(false);
          sceneRef.current?.applyCatalogUpdate([], [], true);
        }}
      />

      {/* Add / Edit Book modal */}
      <BookFormModal
        open={bookFormState.open}
        mode={bookFormState.mode}
        initialBook={bookFormState.book}
        initialCoverBlob={bookFormState.book ? (coversRef.current.get(bookFormState.book.id) ?? null) : null}
        onClose={() => setBookFormState((s) => ({ ...s, open: false }))}
        onSubmit={handleSubmitBookForm}
      />

      {/* Calm Reader modal (C key / Čítať) */}
      <CalmReaderModal
        open={calmReaderState.open}
        book={calmReaderState.bookId ? (books.find((b) => b.id === calmReaderState.bookId) ?? null) : null}
        highlightNoteId={calmReaderState.highlightNoteId}
        highlightChapterId={calmReaderState.highlightChapterId}
        initialOpenQuickNote={calmReaderState.initialOpenQuickNote}
        onClose={() => setCalmReaderState({ open: false, bookId: null })}
        onOpen3D={(bookId) => sceneRef.current?.flyToBook(bookId, false, true)}
        onEditBook={(bookId) => {
          const found = books.find((b) => b.id === bookId) ?? null;
          if (found) setBookFormState({ open: true, mode: 'edit', book: found });
        }}
        onAddQuickNote={handleAddQuickNote}
      />

      {/* Search & Catalog & Sort modal */}
      <LibraryCatalogModal
        open={catalogOpen}
        books={books}
        chunks={chunks}
        activeBookcases={activeBookcases}
        canUndoSort={Boolean(undoSnapshot)}
        onClose={() => setCatalogOpen(false)}
        onAddNew={() => {
          setCatalogOpen(false);
          setBookFormState({ open: true, mode: 'add', book: null });
        }}
        onLocateBook={(bookId) => {
          setCatalogOpen(false);
          sceneRef.current?.flyToBook(bookId, false);
        }}
        onOpenBook={(bookId) => {
          setCatalogOpen(false);
          sceneRef.current?.flyToBook(bookId, false, true);
        }}
        onReadCalm={(bookId, opts) => {
          setCatalogOpen(false);
          setCalmReaderState({
            open: true,
            bookId,
            highlightNoteId: opts?.noteId,
            highlightChapterId: opts?.chapterId,
          });
        }}
        onEditBook={(bookId) => {
          const found = books.find((b) => b.id === bookId) ?? null;
          if (found) {
            setCatalogOpen(false);
            setBookFormState({ open: true, mode: 'edit', book: found });
          }
        }}
        onDeleteBook={handleDeleteBook}
        onSortBooks={handleSortBooks}
        onUndoSort={() => handleRestoreUndo()}
      />

      {/* Extra bookcases, ZIP/JSON backup & search index modal */}
      <TransferAndShelvesModal
        open={transferOpen}
        books={books}
        chunkCount={chunks.length}
        extraBookcases={extraBookcases}
        occupancy={occupancy}
        storageNotice={storageNotice}
        onClose={() => setTransferOpen(false)}
        onAddBookcase={(id) => {
          handleAddExtraBookcase(id);
        }}
        onRemoveBookcase={handleRemoveExtraBookcase}
        onExportZip={handleExportZip}
        onExportBackupJson={handleExportBackupJson}
        onApplyImport={handleApplyImport}
        onRebuildIndex={handleRebuildIndex}
      />

      {/* Quiet keyboard shortcuts overlay toggled by ? */}
      {helpOpen && ready && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ovládanie a skratky"
          className="absolute inset-0 z-50 flex items-center justify-center bg-[#090705]/70 px-4"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="w-full max-w-md px-6 py-5 rounded-sm border border-[#b58d46]/35 shadow-2xl text-[#eadec7]"
            style={{ backgroundColor: 'rgba(18, 13, 10, 0.96)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#b58d46]/25">
              <h2 className="font-book text-xl text-[#f3e8d4]">Ovládanie čitárne</h2>
              <button
                type="button"
                aria-label="Zavrieť pomoc"
                onClick={() => setHelpOpen(false)}
                className="p-1 text-[#b8a182] hover:text-[#f5ebd9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 mt-4 font-ui text-xs">
              <dt className="text-[#d9b36b] font-medium">Klik na knihu</dt>
              <dd className="text-[#d7c6ab]">Vyberie knihu · ďalší klik ju otvorí · ťahaním ju otočíš</dd>
              <dt className="text-[#d9b36b] font-medium">Ťahanie knihy</dt>
              <dd className="text-[#d7c6ab]">Preloží zväzok na inú policu alebo do druhej knižnice</dd>
              <dt className="text-[#d9b36b] font-medium">N / Ctrl+K / /</dt>
              <dd className="text-[#d7c6ab]">Pridať novú knihu / otvoriť kartotéku a vyhľadávanie</dd>
              <dt className="text-[#d9b36b] font-medium">Šípky</dt>
              <dd className="text-[#d7c6ab]">Výber knihy na policiach · listovanie strán · pohyb v režime P</dd>
              <dt className="text-[#d9b36b] font-medium">Enter / C</dt>
              <dd className="text-[#d7c6ab]">Otvorí 3D knihu / otvorí pokojný režim čítania</dd>
              <dt className="text-[#d9b36b] font-medium">P</dt>
              <dd className="text-[#d7c6ab]">Zapne režim preloženia vybranej knihy</dd>
              <dt className="text-[#d9b36b] font-medium">Esc</dt>
              <dd className="text-[#d7c6ab]">Zavrie a vráti knihu späť na jej presné miesto</dd>
              <dt className="text-[#d9b36b] font-medium">1 – {visiblePresets.length} / R</dt>
              <dd className="text-[#d7c6ab]">Prepnutie pohľadov miestnosti / návrat na hlavný záber</dd>
              <dt className="text-[#d9b36b] font-medium">M / H / F</dt>
              <dd className="text-[#d7c6ab]">Zvuk (krb, dážď, papier) / skryť lištu / snímková frekvencia</dd>
              <dt className="text-[#d9b36b] font-medium">?</dt>
              <dd className="text-[#d7c6ab]">Zobrazí alebo skryje túto nápovedu</dd>
            </dl>
          </div>
        </div>
      )}

      {contextLost && (
        <div
          role="alert"
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0c0a08]/95 text-center px-6"
        >
          <h2 className="font-book text-2xl text-[#ede3d2] mb-2">
            Obraz sa na chvíľu odmlčal
          </h2>
          <p className="font-ui text-sm text-[#c7b398] max-w-md mb-6">
            Grafický kontext prehliadača sa prerušil. Obnovením stránky sa čitáreň znovu rozsvieti.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 text-sm font-ui text-[#160f0b] bg-[#d4a85a] hover:bg-[#e3ba70] rounded-sm ui-fade cursor-pointer"
          >
            Obnoviť pohľad
          </button>
        </div>
      )}

      {/* Quiet minimal top-left title & poetic caption whisper (auto-hides on idle) */}
      <header
        className={`pointer-events-none absolute top-4 left-5 sm:top-5 sm:left-6 z-10 max-w-xs sm:max-w-sm dock-transition ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
        }`}
      >
        <div
          className="inline-block px-3.5 py-2 rounded-sm"
          style={{
            background: 'linear-gradient(135deg, rgba(16, 11, 8, 0.72) 0%, rgba(16, 11, 8, 0.24) 100%)',
          }}
        >
          <h1 className="font-book text-xl sm:text-2xl tracking-[0.02em] text-[#f2e7d3] leading-tight">
            Tichá čitáreň
          </h1>
          <p className="font-book italic text-sm text-[#d3be9d] mt-0.5 leading-snug">
            {presetMeta.caption}
          </p>
        </div>
      </header>

      {/* Auto-hiding collapsible bottom dock with ZERO horizontal scrollbar */}
      <div
        className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 w-[min(95vw,1060px)]"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            pokeActivity();
            setDockOpen((prev) => !prev);
          }}
          aria-expanded={dockOpen}
          aria-label={dockOpen ? 'Skryť ovládanie' : 'Zobraziť ovládanie'}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-ui text-xs tracking-wide text-[#d4c1a5] hover:text-[#f5ebd9] border border-[#b58d46]/25 cursor-pointer dock-transition focus-visible:outline-2 focus-visible:outline-[#d4a85a] ${
            showToggle ? 'pointer-events-auto opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-3'
          }`}
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.86)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Skryť</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ovládanie</span>
            </>
          )}
        </button>

        <nav
          aria-label="Pohľady a správa knižnice"
          className={`flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1.5 px-2.5 sm:px-3 py-2 rounded-sm border border-[#b58d46]/25 shadow-2xl w-fit max-w-full dock-transition ${
            showChrome
              ? 'pointer-events-auto opacity-100 translate-y-0'
              : 'pointer-events-none opacity-0 translate-y-5'
          }`}
          style={{ backgroundColor: 'rgba(18, 13, 10, 0.88)' }}
        >
          {/* Camera presets */}
          <div className="flex flex-wrap items-center justify-center gap-1" role="tablist" aria-label="Zábery miestnosti">
            {visiblePresets.map((preset) => {
              const active = preset.id === activePreset;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-sm font-book text-sm ui-fade cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a] ${
                    active
                      ? 'bg-[#c99b4f]/22 text-[#f6ebd7] border border-[#c99b4f]/50'
                      : 'text-[#c3af92] hover:text-[#f0e3cb] hover:bg-[#ffffff]/5 border border-transparent'
                  }`}
                >
                  <span className="font-ui text-[11px] text-[#9f8665] mr-1 tabular-nums">
                    {preset.keyHint}
                  </span>
                  {preset.label}
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline-block w-px h-5 bg-[#b58d46]/25 shrink-0 mx-0.5" aria-hidden="true" />

          {/* Collection actions */}
          <div className="flex flex-wrap items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => {
                pokeActivity();
                setBookFormState({ open: true, mode: 'add', book: null });
              }}
              aria-label="Pridať novú knihu"
              title="Pridať knihu (N)"
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#f6ebd7] bg-[#c99b4f]/18 hover:bg-[#c99b4f]/30 border border-[#c99b4f]/45 cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pridať</span>
            </button>

            <button
              type="button"
              onClick={() => {
                pokeActivity();
                setCatalogOpen(true);
              }}
              aria-label="Otvoriť katalóg a vyhľadávanie"
              title="Hľadať / Kartotéka (/)"
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#d6c2a5] hover:text-[#f5ebd9] hover:bg-[#ffffff]/5 border border-transparent cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kartotéka</span>
            </button>

            <button
              type="button"
              onClick={() => {
                pokeActivity();
                setTransferOpen(true);
              }}
              aria-label="Záloha a ďalšie knižnice"
              title="Prenos a police"
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#d6c2a5] hover:text-[#f5ebd9] hover:bg-[#ffffff]/5 border border-transparent cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Police a záloha</span>
              <span className="md:hidden">Záloha</span>
            </button>
          </div>

          <span className="hidden sm:inline-block w-px h-5 bg-[#b58d46]/25 shrink-0 mx-0.5" aria-hidden="true" />

          {/* Room controls */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleSelectPreset('hero')}
              aria-label="Vrátiť počiatočný pohľad"
              title="Počiatočný pohľad (R)"
              className="whitespace-nowrap shrink-0 p-1.5 rounded-sm text-[#c3af92] hover:text-[#f0e3cb] hover:bg-[#ffffff]/5 cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleToggleAudio}
              aria-pressed={audioEnabled}
              aria-label={audioEnabled ? 'Vypnúť zvuk krbu a dažďa' : 'Zapnúť zvuk krbu a dažďa'}
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm font-ui text-xs ui-fade cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d4a85a] ${
                audioEnabled
                  ? 'bg-[#c99b4f]/22 text-[#f6ebd7] border border-[#c99b4f]/50'
                  : 'text-[#c3af92] hover:text-[#f0e3cb] hover:bg-[#ffffff]/5 border border-transparent'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{audioEnabled ? 'Zvuk' : 'Ticho'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleQuality}
              aria-label="Prepnúť kvalitu obrazu"
              className="whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-sm font-ui text-xs text-[#c3af92] hover:text-[#f0e3cb] hover:bg-[#ffffff]/5 border border-transparent cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              {quality === 'high' ? 'Vysoká' : 'Úsporná'}
            </button>

            <button
              type="button"
              onClick={() => {
                pokeActivity();
                setHelpOpen((prev) => !prev);
              }}
              aria-label="Zobraziť nápovedu ovládania"
              title="Nápoveda (?)"
              className="whitespace-nowrap shrink-0 p-1.5 rounded-sm text-[#c3af92] hover:text-[#f0e3cb] hover:bg-[#ffffff]/5 cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
            >
              <HelpCircle className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </nav>
      </div>
    </main>
  );
}
