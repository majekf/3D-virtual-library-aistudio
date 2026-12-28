export interface WrittenDateInfo {
  raw: string;
  yearStart?: number;
  yearEnd?: number;
  isApproximate?: boolean;
}

export type ReadPrecision = 'day' | 'month' | 'year';

export interface ReadEventRecord {
  id: string;
  raw: string;
  precision: ReadPrecision;
  dateIso?: string;
  year?: number;
  impression?: string;
}

const SLOVAK_MONTHS: ReadonlyArray<[string, number]> = [
  ['januar', 1],
  ['februar', 2],
  ['marec', 3],
  ['april', 4],
  ['maj', 5],
  ['jun', 6],
  ['jul', 7],
  ['august', 8],
  ['september', 9],
  ['oktober', 10],
  ['november', 11],
  ['december', 12],
];

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Parses flexible literary written dates:
 * - "1866" -> { raw: "1866", yearStart: 1866, yearEnd: 1866 }
 * - "okolo 1600", "cca 1600", "~1600" -> { raw, yearStart: 1600, yearEnd: 1600, isApproximate: true }
 * - "1605–1615" or "1605 - 1615" -> { raw, yearStart: 1605, yearEnd: 1615 }
 * - "8. storočie pred Kr.", "8. stor. pr. n. l." -> { raw, yearStart: -800, yearEnd: -701, isApproximate: true }
 * - "19. storočie" -> { raw, yearStart: 1801, yearEnd: 1900, isApproximate: true }
 */
export function parseWrittenDate(input: string | number | undefined | null): WrittenDateInfo | undefined {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return undefined;
    const yr = Math.round(input);
    return {
      raw: String(yr),
      yearStart: yr,
      yearEnd: yr,
      isApproximate: false,
    };
  }

  if (typeof input !== 'string') return undefined;
  const raw = input.trim();
  if (!raw) return undefined;

  const norm = stripDiacritics(raw).replace(/[—–−]/g, '-');
  const isBce = /\b(pred kr|pr\.?\s*n\.?\s*l|bce|bc)\b/i.test(norm);
  const approxHint = /\b(okolo|cca|ca|priblizne|asi)\b|^~/.test(norm);

  // Century notation: e.g. "8. storocie pred Kr." or "19. stor."
  const centuryMatch = /(\d{1,2})\s*\.?\s*(storocie|stor\.?|st\.?)/i.exec(norm);
  if (centuryMatch) {
    const c = Number(centuryMatch[1]);
    if (c >= 1 && c <= 30) {
      if (isBce) {
        return {
          raw,
          yearStart: -(c * 100),
          yearEnd: -((c - 1) * 100 + 1),
          isApproximate: true,
        };
      }
      return {
        raw,
        yearStart: (c - 1) * 100 + 1,
        yearEnd: c * 100,
        isApproximate: true,
      };
    }
  }

  // Range notation: e.g. "1605-1615" or "450-430 pred Kr."
  const rangeMatch = /(-?\d{1,4})\s*-\s*(-?\d{1,4})/.exec(norm);
  if (rangeMatch) {
    let a = Number(rangeMatch[1]);
    let b = Number(rangeMatch[2]);
    if (isBce) {
      a = -Math.abs(a);
      b = -Math.abs(b);
    }
    const yearStart = Math.min(a, b);
    const yearEnd = Math.max(a, b);
    return {
      raw,
      yearStart,
      yearEnd,
      isApproximate: approxHint,
    };
  }

  // Single year: e.g. "1866", "okolo 1600", "450 pred Kr.", "-750"
  const yearMatch = /(-?\d{1,4})/.exec(norm);
  if (yearMatch) {
    let y = Number(yearMatch[1]);
    if (isBce) {
      y = -Math.abs(y);
    }
    return {
      raw,
      yearStart: y,
      yearEnd: y,
      isApproximate: approxHint,
    };
  }

  return {
    raw,
    isApproximate: true,
  };
}

export function formatWrittenDateSummary(info?: WrittenDateInfo): string {
  if (!info) return '';
  return info.raw.trim();
}

export function formatNormalizedYearRange(info?: WrittenDateInfo): string {
  if (!info || info.yearStart === undefined) return '';
  const fmtYear = (y: number) => (y < 0 ? `${Math.abs(y)} pred Kr.` : String(y));
  const prefix = info.isApproximate ? 'cca ' : '';
  if (info.yearEnd !== undefined && info.yearEnd !== info.yearStart) {
    return `${prefix}${fmtYear(info.yearStart)} – ${fmtYear(info.yearEnd)}`;
  }
  return `${prefix}${fmtYear(info.yearStart)}`;
}

export function getWrittenDateSortYear(info?: WrittenDateInfo): number | undefined {
  if (!info) return undefined;
  return info.yearStart ?? info.yearEnd;
}

export function doesWrittenDateMatchRange(
  info: WrittenDateInfo | undefined,
  fromYear?: number,
  toYear?: number,
): boolean {
  if (fromYear === undefined && toYear === undefined) return true;
  if (!info || info.yearStart === undefined) return false;
  const start = info.yearStart;
  const end = info.yearEnd ?? info.yearStart;
  if (fromYear !== undefined && end < fromYear) return false;
  if (toYear !== undefined && start > toYear) return false;
  return true;
}

/**
 * Parses flexible reading dates:
 * - "2026-10-14" or "14.10.2026" -> precision: 'day'
 * - "2026-10" or "október 2026" -> precision: 'month'
 * - "2025" -> precision: 'year'
 */
export function parseReadEvent(rawInput: string, id?: string): ReadEventRecord | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const eid = id ?? `read-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const pad = (n: number) => String(n).padStart(2, '0');

  // ISO day: YYYY-MM-DD
  const isoDay = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (isoDay) {
    const y = Number(isoDay[1]);
    const m = Math.max(1, Math.min(12, Number(isoDay[2])));
    const d = Math.max(1, Math.min(31, Number(isoDay[3])));
    return { id: eid, raw, precision: 'day', dateIso: `${y}-${pad(m)}-${pad(d)}`, year: y };
  }

  // SK day: DD.MM.YYYY
  const skDay = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(raw);
  if (skDay) {
    const d = Math.max(1, Math.min(31, Number(skDay[1])));
    const m = Math.max(1, Math.min(12, Number(skDay[2])));
    const y = Number(skDay[3]);
    return { id: eid, raw, precision: 'day', dateIso: `${y}-${pad(m)}-${pad(d)}`, year: y };
  }

  // ISO month: YYYY-MM
  const isoMonth = /^(\d{4})-(\d{1,2})$/.exec(raw);
  if (isoMonth) {
    const y = Number(isoMonth[1]);
    const m = Math.max(1, Math.min(12, Number(isoMonth[2])));
    return { id: eid, raw, precision: 'month', dateIso: `${y}-${pad(m)}`, year: y };
  }

  // Month name + year: "október 2026"
  const norm = stripDiacritics(raw);
  for (const [mName, mNum] of SLOVAK_MONTHS) {
    if (norm.includes(mName)) {
      const yMatch = /(\d{4})/.exec(norm);
      if (yMatch) {
        const y = Number(yMatch[1]);
        return { id: eid, raw, precision: 'month', dateIso: `${y}-${pad(mNum)}`, year: y };
      }
    }
  }

  // Pure year: YYYY
  const yearOnly = /^(\d{4})$/.exec(raw);
  if (yearOnly) {
    const y = Number(yearOnly[1]);
    return { id: eid, raw, precision: 'year', dateIso: String(y), year: y };
  }

  // Extract any 4-digit year if freeform text
  const anyYear = /(\d{4})/.exec(raw);
  return {
    id: eid,
    raw,
    precision: 'year',
    ...(anyYear ? { year: Number(anyYear[1]) } : {}),
  };
}

export function doesReadHistoryMatchYear(
  history: readonly ReadEventRecord[] | undefined,
  readYear?: number,
): boolean {
  if (readYear === undefined) return true;
  if (!history || history.length === 0) return false;
  return history.some((ev) => ev.year === readYear);
}
