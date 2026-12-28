import { BookOpen, Sparkles } from 'lucide-react';

interface FirstRunModalProps {
  open: boolean;
  onChooseSample: () => void;
  onChooseEmpty: () => void;
}

export function FirstRunModal({ open, onChooseSample, onChooseEmpty }: FirstRunModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Výber úvodnej zbierky"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090705]/80 px-4"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-lg px-6 py-6 rounded-sm border border-[#b58d46]/40 shadow-2xl text-[#eadec7]"
        style={{ backgroundColor: 'rgba(18, 13, 10, 0.97)' }}
      >
        <div className="border-b border-[#b58d46]/25 pb-4">
          <p className="font-ui text-[11px] uppercase tracking-[0.14em] text-[#b89252]">
            Prvé otvorenie čitárne
          </p>
          <h2 className="font-book text-2xl text-[#f5ead6] mt-1">
            Vitaj vo svojej tichej knižnici
          </h2>
          <p className="font-book italic text-sm text-[#cbb495] mt-2 leading-relaxed">
            Miestnosť je pripravená a kozub už horí. Chceš police naplniť pripravenou ukážkovou zbierkou klasických zväzkov, alebo začať s prázdnou knižnicou a ukladať si iba vlastné knihy?
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
          <button
            type="button"
            autoFocus
            onClick={onChooseSample}
            className="flex flex-col items-start text-left p-4 rounded-sm border border-[#c99b4f]/60 bg-[#c99b4f]/16 hover:bg-[#c99b4f]/26 cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
          >
            <span className="inline-flex items-center gap-2 font-book text-base text-[#f6ebd7]">
              <Sparkles className="w-4 h-4 text-[#ddb36a]" aria-hidden="true" />
              Ukážková zbierka
            </span>
            <span className="font-ui text-xs text-[#cbb89b] mt-1.5 leading-snug">
              Zaplní orechové police slovenskými a svetovými klasikami. Môžeš ich hneď listovať, prekladať aj dopĺňať.
            </span>
          </button>

          <button
            type="button"
            onClick={onChooseEmpty}
            className="flex flex-col items-start text-left p-4 rounded-sm border border-[#b58d46]/30 bg-[#ffffff]/[0.02] hover:bg-[#ffffff]/[0.06] cursor-pointer ui-fade focus-visible:outline-2 focus-visible:outline-[#d4a85a]"
          >
            <span className="inline-flex items-center gap-2 font-book text-base text-[#efe2cb]">
              <BookOpen className="w-4 h-4 text-[#bfa06e]" aria-hidden="true" />
              Prázdne police
            </span>
            <span className="font-ui text-xs text-[#b5a288] mt-1.5 leading-snug">
              Začneš s čistými policami a pridáš si svoju úplne prvú knihu podľa vlastného výberu.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
