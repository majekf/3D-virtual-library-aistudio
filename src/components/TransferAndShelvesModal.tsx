import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FolderArchive,
  FolderPlus,
  Library,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  EXTRA_BOOKCASE_SPOTS,
  type BookRecord,
  type ExtraBookcaseId,
} from '../library/bookModel';
import { canRemoveExtraBookcase, type OccupancyReport } from '../library/bookOperations';
import { fetchAiStatus, type AiClientStatus } from '../library/aiClient';
import { parseAndValidateImportZip } from '../library/exportZip';
import { parseAndValidateImportBundle, type ValidatedImportPayload } from '../library/libraryStorage';

export interface TransferAndShelvesModalProps {
  open: boolean;
  books: readonly BookRecord[];
  chunkCount: number;
  extraBookcases: readonly ExtraBookcaseId[];
  occupancy: OccupancyReport;
  storageNotice?: string;
  onClose: () => void;
  onAddBookcase: (id: ExtraBookcaseId) => void;
  onRemoveBookcase: (id: ExtraBookcaseId) => void;
  onExportZip: () => Promise<void>;
  onExportBackupJson: () => Promise<void>;
  onApplyImport: (payload: ValidatedImportPayload, mode: 'replace' | 'merge') => Promise<void>;
  onRebuildIndex: () => Promise<void>;
}

export function TransferAndShelvesModal({
  open,
  books,
  chunkCount,
  extraBookcases,
  occupancy,
  storageNotice,
  onClose,
  onAddBookcase,
  onRemoveBookcase,
  onExportZip,
  onExportBackupJson,
  onApplyImport,
  onRebuildIndex,
}: TransferAndShelvesModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<ValidatedImportPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiClientStatus | null>(null);
  const [indexNotice, setIndexNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setImportError(null);
    setPendingImport(null);
    setIndexNotice(null);
    void fetchAiStatus().then(setAiStatus);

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

  const handleFileSelected = async (file: File) => {
    setImportError(null);
    setPendingImport(null);
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.zip') || file.type === 'application/zip') {
        const bytes = await file.arrayBuffer();
        const validated = await parseAndValidateImportZip(bytes);
        setPendingImport(validated);
      } else {
        const text = await file.text();
        const validated = await parseAndValidateImportBundle(text);
        setPendingImport(validated);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Súbor zálohy sa nepodarilo načítať.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const pct = Math.min(100, Math.round(occupancy.ratio * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Knižnice a prenos zbierky"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090705]/78 px-3 py-4 overflow-y-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto px-5 sm:px-6 py-5 rounded-sm border border-[#b58d46]/40 shadow-2xl text-[#eadec7]"
        style={{ backgroundColor: 'rgba(18, 13, 10, 0.98)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#b58d46]/25">
          <h2 className="font-book text-xl sm:text-2xl text-[#f4ead7]">
            Police, záloha a index
          </h2>
          <button
            type="button"
            aria-label="Zavrieť okno"
            onClick={onClose}
            className="p-1.5 text-[#b8a182] hover:text-[#f5ebd9] cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {storageNotice && (
          <div className="mt-3 px-3 py-2 rounded-sm border border-[#b8674b]/50 bg-[#4a1f1c]/40 font-ui text-xs text-[#f4d7cb]">
            {storageNotice}
          </div>
        )}

        {/* Section 1: Extra bookcases */}
        <section className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-book text-lg text-[#f1e4ce] flex items-center gap-2">
              <Library className="w-4 h-4 text-[#d4a85a]" aria-hidden="true" />
              <span>Rozšírenie knižníc</span>
            </h3>
            <span className="font-ui text-xs tabular-nums text-[#bfa98a]">
              Zaplnené: {pct} % · voľno cca {occupancy.estimatedFreeSlots} kníh
            </span>
          </div>

          <div className="w-full h-1.5 bg-[#ffffff]/10 rounded-xs overflow-hidden mt-2">
            <div
              className="h-full bg-[#c99b4f] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            {(['extra-1', 'extra-2'] as const).map((id) => {
              const spot = EXTRA_BOOKCASE_SPOTS[id];
              const installed = extraBookcases.includes(id);
              const countHere = books.filter((b) => b.placement.bookcaseId === id).length;
              const removable = installed && canRemoveExtraBookcase(books, id);

              return (
                <div
                  key={id}
                  className="p-3.5 rounded-sm border border-[#b58d46]/25 bg-[#140e0b] flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="font-book text-base text-[#f3e8d4]">{spot.shortLabel}</p>
                    <p className="font-ui text-[11px] text-[#cbb595] mt-0.5">{spot.label}</p>
                    <p className="font-ui text-[11px] text-[#9c8669] mt-1 leading-snug">
                      {spot.description}
                    </p>
                  </div>

                  {installed ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#b58d46]/15">
                      <span className="font-ui text-[11px] text-[#d4b072]">
                        Pridaná ({countHere} {countHere === 1 ? 'kniha' : 'kníh'})
                      </span>
                      {removable ? (
                        <button
                          type="button"
                          onClick={() => onRemoveBookcase(id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-[#b8674b]/45 text-[#e6b6a6] hover:bg-[#b85242]/20 font-ui text-[11px] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Odstrániť</span>
                        </button>
                      ) : (
                        <span className="font-ui text-[10px] text-[#968066]">
                          Pre odstránenie presuň knihy
                        </span>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAddBookcase(id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#c99b4f]/50 bg-[#c99b4f]/16 hover:bg-[#c99b4f]/28 font-ui text-xs text-[#f6ebd7] cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Postaviť na túto stenu</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 2: Export & Import (.zip + .json) */}
        <section className="mt-6 pt-5 border-t border-[#b58d46]/25">
          <h3 className="font-book text-lg text-[#f1e4ce]">Export a import celej knižnice</h3>
          <p className="font-ui text-xs text-[#b5a184] mt-1 leading-relaxed">
            Balík ZIP obsahuje úplnú zálohu na prenos aj čitateľné texty kníh a poznámok vo formáte Markdown spolu s obálkami.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 mt-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onExportZip()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer disabled:opacity-50"
            >
              <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportovať balík (.zip)</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void onExportBackupJson()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border border-[#b58d46]/35 bg-[#ffffff]/[0.03] hover:bg-[#ffffff]/[0.08] font-ui text-xs text-[#efe3cd] cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Záloha (.json)</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileSelected(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm border border-[#b58d46]/40 bg-[#ffffff]/[0.03] hover:bg-[#ffffff]/[0.08] font-ui text-xs text-[#efe3cd] cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Načítať zálohu (.zip / .json)</span>
            </button>
          </div>

          {importError && (
            <div
              role="alert"
              className="mt-3 px-3.5 py-2.5 rounded-sm border border-[#b8674b]/60 bg-[#4a1f1c]/45 font-ui text-xs text-[#f6d9cd]"
            >
              {importError}
            </div>
          )}

          {pendingImport && (
            <div className="mt-3 p-4 rounded-sm border border-[#c99b4f]/45 bg-[#1c140e]">
              <p className="font-book text-base text-[#f5ead6]">
                Pripravená záloha: {pendingImport.bookCount} kníh
                {pendingImport.extraBookcases.length > 0 ? ` · ${pendingImport.extraBookcases.length} pridané knižnice` : ''}
              </p>
              <p className="font-ui text-xs text-[#cbb595] mt-1">
                Ako chceš túto zálohu použiť?
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await onApplyImport(pendingImport, 'replace');
                    setBusy(false);
                    setPendingImport(null);
                  }}
                  className="px-3.5 py-1.5 rounded-sm bg-[#d4a85a] hover:bg-[#e3ba70] font-ui text-xs font-medium text-[#18100a] cursor-pointer"
                >
                  Nahradiť aktuálnu zbierku
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await onApplyImport(pendingImport, 'merge');
                    setBusy(false);
                    setPendingImport(null);
                  }}
                  className="px-3.5 py-1.5 rounded-sm border border-[#c99b4f]/50 bg-[#c99b4f]/16 hover:bg-[#c99b4f]/28 font-ui text-xs text-[#f5ead6] cursor-pointer"
                >
                  Pridať k existujúcim
                </button>
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="px-3 py-1.5 rounded-sm font-ui text-xs text-[#c7b396] hover:text-[#f6ebd7] cursor-pointer"
                >
                  Zrušiť
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Section 3: Search Index & Local AI Readiness */}
        <section className="mt-6 pt-5 border-t border-[#b58d46]/25 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-book text-lg text-[#f1e4ce]">Vyhľadávací index a AI pomoc</h3>
              <p className="font-ui text-xs text-[#b5a184] mt-0.5">
                Zaindexovaných {chunkCount} úryvkov zo všetkých kníh, kapitol a poznámok.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onRebuildIndex();
                setBusy(false);
                setIndexNotice('Vyhľadávací index bol prepočítaný.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#b58d46]/35 hover:bg-[#c99b4f]/15 font-ui text-xs text-[#efe3cd] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Prepočítať index</span>
            </button>
          </div>

          {indexNotice && (
            <p className="font-ui text-xs text-[#d9bc88]">{indexNotice}</p>
          )}

          {aiStatus && (
            <div className="px-3 py-2 rounded-sm border border-[#b58d46]/20 bg-[#140e0b] font-ui text-[11px] text-[#cbb595]">
              {aiStatus.hasChatModel
                ? `Pripojený jazykový model: ${aiStatus.provider} (${aiStatus.model}). Všetky funkcie majú aj plnú lokálnu zálohu bez internetu.`
                : 'Režim bez externého AI kľúča: hľadanie, náčrt osnovy, návrhy obálok aj odpovede na otázky fungujú plne lokálne.'}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
