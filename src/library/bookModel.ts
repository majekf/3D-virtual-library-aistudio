import {
  BOOK_COVER_PALETTE,
  DEFAULT_BOOKCASE_DIMS,
  createRng,
  generateShelfBooks,
  type BookPlacementKind,
  type BookcaseDimensions,
  type ReservedSlot,
} from './bookLayout';
import {
  parseReadEvent,
  parseWrittenDate,
  type ReadEventRecord,
  type WrittenDateInfo,
} from './dateParser';

export type BookcaseId = 'left' | 'right' | 'extra-1' | 'extra-2';
export type ExtraBookcaseId = 'extra-1' | 'extra-2';
export type ReadingStatus = 'wishlist' | 'reading' | 'read' | 'paused';
export type LegacyReadingStatus = ReadingStatus | 'unread';
export type BindingMaterial = 'leather' | 'cloth' | 'parchment' | 'buckram';
export type BindingOrnament = 'fillets' | 'medallion' | 'bands' | 'corner' | 'rosette' | 'arch' | 'plain';

export type BookNoteKind = 'thought' | 'quote' | 'knowledge' | 'question';

export interface BookNote {
  id: string;
  title?: string;
  text: string;
  location?: string;
  tags: string[];
  kind: BookNoteKind;
  createdAt: string;
  updatedAt: string;
}

export interface BookChapter {
  id: string;
  title: string;
  text: string;
}

export interface BookContent {
  summary?: string;
  chapters: BookChapter[];
}

export type ProvenanceSource = 'human' | 'ai' | 'open-library';

export interface ProvenanceRecord {
  source: ProvenanceSource;
  sourceUrl?: string;
  model?: string;
  updatedAt: string;
}

export interface BookBinding {
  color: string;
  accentColor: string;
  textColor: string;
  material: BindingMaterial;
  ornament: BindingOrnament;
  paletteIndex: number;
  hasRaisedBands: boolean;
  wornLevel: number;
}

export interface BookDimensions {
  thickness: number; // width along shelf X (or cover width when display)
  height: number;    // height along Y
  depth: number;     // depth along Z (or thickness when display)
}

export interface BookPlacementRef {
  bookcaseId: BookcaseId;
  bayIndex: number;
  shelfIndex: number;
  order: number;
  mode: BookPlacementKind;
}

export interface BookRecord {
  id: string;
  title: string;
  authors: string[];
  /** Synced display string joined from `authors` (empty if no author entered) */
  author: string;
  description: string;
  /** Optional integer year (kept synced with writtenDate.yearStart when known) */
  year?: number;
  writtenDate?: WrittenDateInfo;
  genre: string;
  language: string;
  isbn?: string;
  rating?: number;
  tags?: string[];
  /** Derived legacy plain-text note string synced from `notes` */
  note: string;
  notes: BookNote[];
  content?: BookContent;
  readingStatus: ReadingStatus;
  readHistory: ReadEventRecord[];
  provenance: Record<string, ProvenanceRecord>;
  coverUrl?: string;
  hasCustomCover?: boolean;
  binding: BookBinding;
  dimensions: BookDimensions;
  placement: BookPlacementRef;
  addedAt: string;
  createdAt: string;
  updatedAt: string;
  /** Whether this volume carries a distinct curated classic edition spine label */
  isFeaturedClassic?: boolean;
}

export interface ComputedBookSlot {
  bookId: string;
  bookcaseId: BookcaseId;
  bayIndex: number;
  shelfIndex: number;
  order: number;
  mode: BookPlacementKind;
  /** Local X center within bay [-bayInnerWidth/2, +bayInnerWidth/2] */
  x: number;
  /** Local Y bottom of book */
  y: number;
  /** Local Z center relative to shelf center (positive = toward room front) */
  z: number;
  width: number;
  height: number;
  depth: number;
  tiltZ: number;
  yawY: number;
  /** Subtle extra horizontal offset used when neighbors part for a gap */
  shiftX?: number;
}

export interface BlockedRange {
  min: number;
  max: number;
}

export interface ShelfKey {
  bookcaseId: BookcaseId;
  bayIndex: number;
  shelfIndex: number;
}

export interface BookcaseLayoutConfig {
  id: BookcaseId;
  seed: number;
  dims: BookcaseDimensions;
  displaySlots: ReadonlyArray<{ bay: number; shelf: number; frac: number }>;
  curioSlots: ReadonlyArray<ReservedSlot & { kind: 'ceramicVase' | 'brassVase' | 'oilLamp' | 'encyclopedia' }>;
}

export const BOOKCASE_CONFIGS: Record<BookcaseId, BookcaseLayoutConfig> = {
  left: {
    id: 'left',
    seed: 108,
    dims: DEFAULT_BOOKCASE_DIMS,
    displaySlots: [
      { bay: 0, shelf: 3, frac: 0.62 },
      { bay: 1, shelf: 1, frac: 0.55 },
    ],
    curioSlots: [
      { bay: 1, shelf: 3, frac: 0.35, width: 0.19, kind: 'ceramicVase' },
      { bay: 0, shelf: 2, frac: 0.25, width: 0.18, kind: 'encyclopedia' },
    ],
  },
  right: {
    id: 'right',
    seed: 242,
    dims: DEFAULT_BOOKCASE_DIMS,
    displaySlots: [
      { bay: 0, shelf: 4, frac: 0.45 },
      { bay: 1, shelf: 2, frac: 0.68 },
    ],
    curioSlots: [
      { bay: 0, shelf: 2, frac: 0.25, width: 0.19, kind: 'oilLamp' },
      { bay: 1, shelf: 3, frac: 0.65, width: 0.19, kind: 'brassVase' },
    ],
  },
  'extra-1': {
    id: 'extra-1',
    seed: 318,
    dims: DEFAULT_BOOKCASE_DIMS,
    displaySlots: [],
    curioSlots: [],
  },
  'extra-2': {
    id: 'extra-2',
    seed: 418,
    dims: DEFAULT_BOOKCASE_DIMS,
    displaySlots: [],
    curioSlots: [],
  },
};

export interface ExtraBookcaseSpot {
  id: ExtraBookcaseId;
  label: string;
  shortLabel: string;
  description: string;
  position: { x: number; y: number; z: number };
  rotationY: number;
}

export const EXTRA_BOOKCASE_SPOTS: Record<ExtraBookcaseId, ExtraBookcaseSpot> = {
  'extra-1': {
    id: 'extra-1',
    label: 'Západná stena pri vstupe',
    shortLabel: 'Knižnica 3',
    description: 'Voľný úsek orechového obloženia pred kozubom, neruší hlavný záber.',
    position: { x: -3.14, y: 0, z: 1.55 },
    rotationY: Math.PI / 2,
  },
  'extra-2': {
    id: 'extra-2',
    label: 'Východná stena pri vstupe',
    shortLabel: 'Knižnica 4',
    description: 'Voľný úsek steny za pohovkou a stojacou lampou.',
    position: { x: 3.14, y: 0, z: 1.75 },
    rotationY: -Math.PI / 2,
  },
};

export function getBookcaseLabel(id: BookcaseId): string {
  switch (id) {
    case 'left':
      return 'Ľavá knižnica';
    case 'right':
      return 'Pravá knižnica';
    case 'extra-1':
      return 'Knižnica 3 (západná stena)';
    case 'extra-2':
      return 'Knižnica 4 (východná stena)';
  }
}

export interface MutedLeatherColorOption {
  id: string;
  label: string;
  paletteIndex: number;
  color: string;
  accentColor: string;
  textColor: string;
  defaultMaterial: BindingMaterial;
}

export const MUTED_LEATHER_COLORS: readonly MutedLeatherColorOption[] = [
  { id: 'tobacco', label: 'Tabaková', paletteIndex: 0, color: '#5a4328', accentColor: '#c9a664', textColor: '#e6cf98', defaultMaterial: 'leather' },
  { id: 'forest', label: 'Tmavozelená', paletteIndex: 1, color: '#213125', accentColor: '#c3a05d', textColor: '#e0c78d', defaultMaterial: 'leather' },
  { id: 'navy', label: 'Námornícka', paletteIndex: 2, color: '#1e2836', accentColor: '#c2a264', textColor: '#e1cb96', defaultMaterial: 'cloth' },
  { id: 'burgundy', label: 'Vínová', paletteIndex: 6, color: '#4a1f1c', accentColor: '#c6a25c', textColor: '#e4c98c', defaultMaterial: 'leather' },
  { id: 'black', label: 'Čierna', paletteIndex: 3, color: '#1f1d1c', accentColor: '#c09c5a', textColor: '#dfc487', defaultMaterial: 'leather' },
  { id: 'cream', label: 'Krémová', paletteIndex: 4, color: '#b9a88a', accentColor: '#6d4e2a', textColor: '#382515', defaultMaterial: 'parchment' },
];

export const BINDING_ORNAMENT_OPTIONS: ReadonlyArray<{ id: BindingOrnament; label: string }> = [
  { id: 'fillets', label: 'Zlatené linky' },
  { id: 'medallion', label: 'Rombový medailón' },
  { id: 'bands', label: 'Architektonické väzy' },
  { id: 'corner', label: 'Nárožné rozety' },
  { id: 'rosette', label: 'Hviezdicová rozeta' },
  { id: 'arch', label: 'Gotický oblúk' },
];

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  wishlist: 'Chcem čítať',
  reading: 'Čítam',
  read: 'Prečítaná',
  paused: 'Odložená',
};

export const BOOK_NOTE_KIND_LABELS: Record<BookNoteKind, string> = {
  thought: 'Myšlienka',
  quote: 'Citát',
  knowledge: 'Poznatok',
  question: 'Otázka',
};

export function normalizeReadingStatus(raw: unknown): ReadingStatus {
  if (raw === 'reading' || raw === 'read' || raw === 'paused' || raw === 'wishlist') {
    return raw;
  }
  if (raw === 'unread') {
    return 'wishlist';
  }
  return 'wishlist';
}

export function normalizeAuthors(authors?: readonly string[] | null, fallbackAuthor?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const pushClean = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  if (Array.isArray(authors)) {
    for (const a of authors) {
      if (typeof a === 'string') pushClean(a);
    }
  }
  if (out.length === 0 && typeof fallbackAuthor === 'string') {
    const raw = fallbackAuthor.trim();
    if (raw && raw.toLowerCase() !== 'neznámy autor') {
      for (const part of raw.split(/[;,]+/)) {
        pushClean(part);
      }
    }
  }
  return out;
}

export function syncBookDerivedFields(book: BookRecord): BookRecord {
  const authors = normalizeAuthors(book.authors, book.author);
  const author = authors.join(', ');
  const writtenDate = book.writtenDate?.raw?.trim()
    ? parseWrittenDate(book.writtenDate.raw) ?? book.writtenDate
    : typeof book.year === 'number' && Number.isFinite(book.year)
      ? parseWrittenDate(String(Math.round(book.year)))
      : undefined;
  const year = writtenDate?.yearStart ?? (typeof book.year === 'number' && Number.isFinite(book.year) ? Math.round(book.year) : undefined);

  const notes: BookNote[] = Array.isArray(book.notes)
    ? book.notes
        .filter((n): n is BookNote => Boolean(n && typeof n.id === 'string' && typeof n.text === 'string' && n.text.trim().length > 0))
        .map((n) => ({
          ...n,
          title: n.title?.trim() || undefined,
          text: n.text.trim(),
          location: n.location?.trim() || undefined,
          tags: Array.isArray(n.tags) ? n.tags.map((t) => t.trim()).filter(Boolean) : [],
          kind: n.kind === 'quote' || n.kind === 'knowledge' || n.kind === 'question' ? n.kind : 'thought',
          createdAt: n.createdAt || book.createdAt || new Date().toISOString(),
          updatedAt: n.updatedAt || n.createdAt || book.updatedAt || new Date().toISOString(),
        }))
    : [];

  if (notes.length === 0 && typeof book.note === 'string' && book.note.trim().length > 0) {
    const ts = book.updatedAt || book.createdAt || `${book.addedAt || '2025-01-01'}T12:00:00.000Z`;
    notes.push({
      id: `${book.id}-note-1`,
      text: book.note.trim(),
      tags: [],
      kind: 'thought',
      createdAt: ts,
      updatedAt: ts,
    });
  }

  const derivedNote = notes.length > 0
    ? notes.map((n) => (n.title ? `${n.title}: ${n.text}` : n.text)).join('\n\n')
    : (book.note?.trim() ?? '');

  const readHistory: ReadEventRecord[] = Array.isArray(book.readHistory)
    ? book.readHistory
        .filter((ev) => ev && typeof ev.id === 'string' && (typeof ev.raw === 'string' || typeof (ev as unknown as { finishedRaw?: string }).finishedRaw === 'string'))
        .map((ev) => {
          const legacy = ev as unknown as { finishedRaw?: string };
          return typeof ev.raw === 'string' ? ev : { ...ev, raw: legacy.finishedRaw ?? '' };
        })
    : [];

  const chapters: BookChapter[] = Array.isArray(book.content?.chapters)
    ? book.content!.chapters
        .filter((c) => c && (c.title?.trim() || c.text?.trim()))
        .map((c, idx) => ({
          id: c.id || `${book.id}-ch-${idx + 1}`,
          title: (c.title || `Kapitola ${idx + 1}`).trim(),
          text: (c.text || '').trim(),
        }))
    : [];
  const summary = book.content?.summary?.trim() || undefined;
  const content: BookContent | undefined = summary || chapters.length > 0
    ? { ...(summary ? { summary } : {}), chapters }
    : undefined;

  const tags = Array.isArray(book.tags)
    ? Array.from(new Set(book.tags.map((t) => t.trim()).filter(Boolean)))
    : undefined;

  const createdAt = book.createdAt || (book.addedAt ? `${book.addedAt}T10:00:00.000Z` : new Date().toISOString());
  const updatedAt = book.updatedAt || createdAt;

  return {
    ...book,
    authors,
    author,
    writtenDate,
    year,
    readingStatus: normalizeReadingStatus(book.readingStatus),
    notes,
    note: derivedNote,
    readHistory,
    content,
    tags: tags && tags.length > 0 ? tags : undefined,
    provenance: book.provenance && typeof book.provenance === 'object' ? book.provenance : {},
    createdAt,
    updatedAt,
  };
}

interface ClassicSeed {
  title: string;
  author: string;
  description: string;
  year: number;
  genre: string;
  language: string;
  note: string;
  readingStatus: ReadingStatus;
  tags?: string[];
}

/**
 * Curated public-domain Slovak & world literary classics with concise original Slovak descriptions.
 * Zero copyrighted blurbs, zero external API calls.
 */
export const CLASSIC_BOOKS_SEED: readonly ClassicSeed[] = [
  {
    title: 'Hájnikova žena',
    author: 'P. O. Hviezdoslav',
    description: 'Lyricko-epický príbeh z horského prostredia o láske, cti a tichej sile prírody pod Babou horou.',
    year: 1886,
    genre: 'Lyricko-epická báseň',
    language: 'Slovenčina',
    note: 'Ideálne na jesenný večer pri krbe.',
    readingStatus: 'read',
  },
  {
    title: 'Marína',
    author: 'Andrej Sládkovič',
    description: 'Slávna ľúbostná báseň spájajúca krásu človeka, domova a nekonečný obzor spomienok.',
    year: 1846,
    genre: 'Poézia',
    language: 'Slovenčina',
    note: 'Klasické prvé vydanie so zlateným chrbtom.',
    readingStatus: 'read',
  },
  {
    title: 'Prostonárodné slovenské povesti',
    author: 'Pavol Dobšinský',
    description: 'Pokladnica ľudových rozprávok plná múdrosti, odvahy a tichého tajomstva starých lesov.',
    year: 1880,
    genre: 'Rozprávky a povesti',
    language: 'Slovenčina',
    note: 'Obľúbená zbierka na pomalé čítanie.',
    readingStatus: 'reading',
  },
  {
    title: 'Dom v stráni',
    author: 'Martin Kukučín',
    description: 'Pokojne plynúci román z dalmatínskeho ostrova o tradíciách, generáciách a ľudskej súdržnosti.',
    year: 1904,
    genre: 'Román',
    language: 'Slovenčina',
    note: 'Založená bordovou stužkou pri šiestej kapitole.',
    readingStatus: 'reading',
  },
  {
    title: 'Smrť Jánošíkova',
    author: 'Ján Botto',
    description: 'Baladická skladba o slobode, nádeji a legende, ktorá sa vryla do pamäti slovenských vrchov.',
    year: 1862,
    genre: 'Poézia',
    language: 'Slovenčina',
    note: 'Útly zväzok v tmavozelenej koži.',
    readingStatus: 'read',
  },
  {
    title: 'Zakliata panna vo Váhu',
    author: 'Janko Kráľ',
    description: 'Romantická balada s tajomným rytmom vody, noci a nepokojného ľudského srdca.',
    year: 1844,
    genre: 'Balada',
    language: 'Slovenčina',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Maco Mlieč',
    author: 'Jozef Gregor Tajovský',
    description: 'Tichý, hlboko ľudský príbeh skromného sluhu, ktorého dobrota prevyšuje okolie.',
    year: 1903,
    genre: 'Poviedka',
    language: 'Slovenčina',
    note: 'Krátka, no nezabudnuteľná próza.',
    readingStatus: 'read',
  },
  {
    title: 'Ťapákovci',
    author: 'Božena Slančíková-Timrava',
    description: 'Bystrý a láskavo kritický obraz rodiny uväznenej v zvykoch a neochote meniť sa.',
    year: 1914,
    genre: 'Novela',
    language: 'Slovenčina',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Pýcha a predsudok',
    author: 'Jane Austenová',
    description: 'Vtipný a jemný román o prvých dojmoch, spoločenských konvenciách a ceste k úprimnému citu.',
    year: 1813,
    genre: 'Klasický román',
    language: 'Angličtina / preklad',
    note: 'Kúpené na jesennom knižnom trhu.',
    readingStatus: 'read',
  },
  {
    title: 'Zločin a trest',
    author: 'F. M. Dostojevskij',
    description: 'Napínavá psychologická štúdia viny, svedomia a hľadania svetla v uličkách Petrohradu.',
    year: 1866,
    genre: 'Psychologický román',
    language: 'Ruština / preklad',
    note: 'Hrubší zväzok, ktorý si žiada ticho.',
    readingStatus: 'reading',
  },
  {
    title: 'Dvadsaťtisíc míľ pod morom',
    author: 'Jules Verne',
    description: 'Dobrodružná výprava ponorkou Nautilus do tajomných hlbín oceánu s kapitánom Nemom.',
    year: 1870,
    genre: 'Dobrodružný román',
    language: 'Francúzština / preklad',
    note: 'S klasickými rytinami na zadných listoch.',
    readingStatus: 'read',
  },
  {
    title: 'Havran a iné básne',
    author: 'Edgar Allan Poe',
    description: 'Temne melódické verše a poviedky plné polnočnej atmosféry, spomienok a napätia.',
    year: 1845,
    genre: 'Poézia a tajomstvo',
    language: 'Angličtina / preklad',
    note: 'Najlepšie čítať za dažďa.',
    readingStatus: 'read',
  },
  {
    title: 'Hamlet',
    author: 'William Shakespeare',
    description: 'Nadčasová tragédia o pochybnostiach, vernosti a ťažobe rozhodnutí na dánskom dvore.',
    year: 1603,
    genre: 'Dráma',
    language: 'Angličtina / preklad',
    note: 'Drobné poznámky ceruzkou na okraji.',
    readingStatus: 'read',
  },
  {
    title: 'Frankenstein',
    author: 'Mary Shelleyová',
    description: 'Gotický román o ambícii, osamelosti a zodpovednosti tvorcu voči vlastnému dielu.',
    year: 1818,
    genre: 'Gotický román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Jana Eyrová',
    author: 'Charlotte Brontëová',
    description: 'Osud hrdinky, ktorá si napriek nepriazni zachováva vlastnú dôstojnosť, odvahu a slobodu.',
    year: 1847,
    genre: 'Klasický román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Vianočná koleda',
    author: 'Charles Dickens',
    description: 'Teplý príbeh premeny zatrpknutého lakomca počas jedinej zimnej noci.',
    year: 1843,
    genre: 'Novela',
    language: 'Angličtina / preklad',
    note: 'Čítať znova v decembri.',
    readingStatus: 'read',
  },
  {
    title: 'Ostrov pokladov',
    author: 'R. L. Stevenson',
    description: 'Morské dobrodružstvo s mapou starého korzára, starým hostincom a napätím do poslednej strany.',
    year: 1883,
    genre: 'Dobrodružný román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'read',
  },
  {
    title: 'Faust',
    author: 'Johann Wolfgang Goethe',
    description: 'Filozofická báseň o túžbe po poznaní, čase a nepokojnom ľudskom hľadaní.',
    year: 1808,
    genre: 'Filozofická dráma',
    language: 'Nemčina / preklad',
    note: 'Zväzok na dlhé zimné večery.',
    readingStatus: 'wishlist',
  },
  {
    title: 'Eugen Onegin',
    author: 'Alexander Puškin',
    description: 'Veršovaný román o nepochopených listoch, minulých možnostiach a jeseni života.',
    year: 1833,
    genre: 'Veršovaný román',
    language: 'Ruština / preklad',
    note: '',
    readingStatus: 'read',
  },
  {
    title: 'Gróf Monte Cristo',
    author: 'Alexandre Dumas',
    description: 'Veľkolepý príbeh vytrvalosti, trpezlivosti a spravodlivosti tiahnuci sa od Marseille po Paríž.',
    year: 1844,
    genre: 'Historický román',
    language: 'Francúzština / preklad',
    note: 'Prvý diel v dvoch väzbách.',
    readingStatus: 'reading',
  },
  {
    title: 'Portrét Doriana Graya',
    author: 'Oscar Wilde',
    description: 'Brilantný román o kráse, márnosti a tajomstve ukrytom v zašlom obraze na povale.',
    year: 1890,
    genre: 'Román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Višňový sad',
    author: 'Anton Pavlovič Čechov',
    description: 'Nostalgická hra o zmene dôb, lúčení sa so starým domovom a tichu medzi vetami.',
    year: 1904,
    genre: 'Dráma',
    language: 'Ruština / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Anna Kareninová',
    author: 'Lev Nikolajevič Tolstoj',
    description: 'Rozsiahly portrét rodiny, vášne a hľadania pokoja v rozbúrenej spoločnosti.',
    year: 1878,
    genre: 'Klasický román',
    language: 'Ruština / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Alica v krajine zázrakov',
    author: 'Lewis Carroll',
    description: 'Hravé snenie plné neobyčajných postáv, slovných hier a tichej detskej zvedavosti.',
    year: 1865,
    genre: 'Fantázia',
    language: 'Angličtina / preklad',
    note: 'Vhodné aj ako oddych po dlhom dni.',
    readingStatus: 'read',
  },
  {
    title: 'Suchá ratolesť',
    author: 'S. Hurban Vajanský',
    description: 'Spoločenský román zo slovenského prostredia o návrate ku koreňom a zodpovednosti.',
    year: 1884,
    genre: 'Román',
    language: 'Slovenčina',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Slávy dcéra',
    author: 'Ján Kollár',
    description: 'Básnická skladba prepájajúca intímny príbeh lásky so spomienkami na dávne kraje.',
    year: 1824,
    genre: 'Poézia',
    language: 'Čeština / slovenčina',
    note: '',
    readingStatus: 'read',
  },
  {
    title: 'Krvavé sonety',
    author: 'P. O. Hviezdoslav',
    description: 'Silný cyklus sonetov obhajujúci pokoj, ľudskosť a dôstojnosť uprostred nepokoja.',
    year: 1919,
    genre: 'Sonety',
    language: 'Slovenčina',
    note: 'Kompaktný kožený zväzok na prvej polici.',
    readingStatus: 'read',
  },
  {
    title: 'Búrlivé výšiny',
    author: 'Emily Brontëová',
    description: 'Drsný a nezabudnuteľný príbeh z yorkshirských vresovísk, kde vietor nikdy neutícha.',
    year: 1847,
    genre: 'Román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Cesta do stredu Zeme',
    author: 'Jules Verne',
    description: 'Výprava starodávnym rukopisom od islandskej sopky až po skryté podzemné more.',
    year: 1864,
    genre: 'Dobrodružný román',
    language: 'Francúzština / preklad',
    note: '',
    readingStatus: 'read',
  },
  {
    title: 'Tri gaštanové kone',
    author: 'Margita Figuli',
    description: 'Baladický príbeh lásky, sľubu a návratu na severné svahy slovenských hôr.',
    year: 1940,
    genre: 'Lyrizovaná próza',
    language: 'Slovenčina',
    note: 'Jeden z najkrajších príbehov v knižnici.',
    readingStatus: 'read',
  },
  {
    title: 'Živý bič',
    author: 'Milo Urban',
    description: 'Silná kronika horskej dediny, ktorá drží spolu napriek ťažkým časom.',
    year: 1927,
    genre: 'Román',
    language: 'Slovenčina',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Malý princ',
    author: 'Antoine de Saint-Exupéry',
    description: 'Tichá rozprávka pre dospelých o priateľstve, zodpovednosti a tom, čo je očiam neviditeľné.',
    year: 1943,
    genre: 'Filozofická rozprávka',
    language: 'Francúzština / preklad',
    note: 'Svetlý plátenný chrbát pri okne.',
    readingStatus: 'read',
  },
  {
    title: 'Malé ženy',
    author: 'Louisa May Alcottová',
    description: 'Hrejivý príbeh štyroch sestier, ich snov a rodinného krbu v premenách ročných období.',
    year: 1868,
    genre: 'Klasický román',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
  {
    title: 'Tajomný hrad v Karpatoch',
    author: 'Jules Verne',
    description: 'Atmosférické putovanie hmlistými lesmi, kde sa v starom hrade prebúdza dávna povesť.',
    year: 1892,
    genre: 'Dobrodružný román',
    language: 'Francúzština / preklad',
    note: '',
    readingStatus: 'reading',
  },
  {
    title: 'Dáma s psíkom',
    author: 'Anton Pavlovič Čechov',
    description: 'Jemné poviedky o náhodných stretnutiach na pobreží a tichých premenách každodennosti.',
    year: 1899,
    genre: 'Poviedky',
    language: 'Ruština / preklad',
    note: '',
    readingStatus: 'read',
  },
  {
    title: 'Kniha džunglí',
    author: 'Rudyard Kipling',
    description: 'Dobrodružné rozprávania z indického pralesa o zákone priateľstva a odvahy.',
    year: 1894,
    genre: 'Poviedky',
    language: 'Angličtina / preklad',
    note: '',
    readingStatus: 'wishlist',
  },
];

/** Doplnkové diela ukážkovej zbierky: [názov, autor, rok, žáner, pôvodný jazyk]. Iba skutočné diela voľných autorov. */
export const SECONDARY_CATALOG: ReadonlyArray<readonly [string, string, number, string, string]> = [
  ['Reštavrácia', 'Ján Kalinčiak', 1860, 'Novela', 'Slovenčina'],
  ['Serbianka', 'Ján Kalinčiak', 1847, 'Novela', 'Slovenčina'],
  ['Knieža liptovské', 'Ján Kalinčiak', 1847, 'Novela', 'Slovenčina'],
  ['Mor ho!', 'Samo Chalupka', 1864, 'Poézia', 'Slovenčina'],
  ['Detvan', 'Andrej Sládkovič', 1853, 'Poézia', 'Slovenčina'],
  ['Ežo Vlkolinský', 'P. O. Hviezdoslav', 1890, 'Epos', 'Slovenčina'],
  ['Gábor Vlkolinský', 'P. O. Hviezdoslav', 1901, 'Epos', 'Slovenčina'],
  ['Herodes a Herodias', 'P. O. Hviezdoslav', 1909, 'Dráma', 'Slovenčina'],
  ['Rysavá jalovica', 'Martin Kukučín', 1885, 'Poviedky', 'Slovenčina'],
  ['Neprebudený', 'Martin Kukučín', 1886, 'Poviedky', 'Slovenčina'],
  ['Mladé letá', 'Martin Kukučín', 1889, 'Novela', 'Slovenčina'],
  ['Keď báčik z Chochoľova umrie', 'Martin Kukučín', 1890, 'Poviedky', 'Slovenčina'],
  ['Mať volá', 'Martin Kukučín', 1926, 'Román', 'Slovenčina'],
  ['Kocúrkovo', 'Ján Chalupka', 1830, 'Dráma', 'Slovenčina'],
  ['Sirota Podhradských', 'Terézia Vansová', 1889, 'Román', 'Slovenčina'],
  ['Proti prúdu', 'Elena Maróthy-Šoltésová', 1894, 'Román', 'Slovenčina'],
  ['Moje deti', 'Elena Maróthy-Šoltésová', 1923, 'Próza', 'Slovenčina'],
  ['Nox et solitudo', 'Ivan Krasko', 1909, 'Poézia', 'Slovenčina'],
  ['Verše', 'Ivan Krasko', 1912, 'Poézia', 'Slovenčina'],
  ['V otroctve', 'Ľudmila Podjavorinská', 1905, 'Novela', 'Slovenčina'],
  ['Žena', 'Ľudmila Podjavorinská', 1910, 'Novela', 'Slovenčina'],
  ['Čin-Čin', 'Ľudmila Podjavorinská', 1943, 'Pre deti', 'Slovenčina'],
  ['Statky-zmätky', 'Jozef Gregor Tajovský', 1909, 'Dráma', 'Slovenčina'],
  ['Svatopluk', 'Ján Hollý', 1833, 'Epos', 'Slovenčina'],
  ['Cyrillo-Metodiada', 'Ján Hollý', 1835, 'Epos', 'Slovenčina'],
  ['René mláďenca príhodi a skúsenosťi', 'Jozef Ignác Bajza', 1784, 'Román', 'Slovenčina'],
  ['Skúsenosť', 'Božena Slančíková-Timrava', 1902, 'Novela', 'Slovenčina'],
  ['Veľké šťastie', 'Božena Slančíková-Timrava', 1906, 'Novela', 'Slovenčina'],
  ['Hrdinovia', 'Božena Slančíková-Timrava', 1918, 'Novela', 'Slovenčina'],
  ['Skon Paľa Ročku', 'Božena Slančíková-Timrava', 1921, 'Novela', 'Slovenčina'],
  ['Všetko za národ', 'Božena Slančíková-Timrava', 1926, 'Novela', 'Slovenčina'],
  ['Adam Šangala', 'Ladislav Nádaši-Jégé', 1923, 'Román', 'Slovenčina'],
  ['Svätopluk', 'Ladislav Nádaši-Jégé', 1928, 'Román', 'Slovenčina'],
  ['Cesta životom', 'Ladislav Nádaši-Jégé', 1930, 'Román', 'Slovenčina'],
  ['Tatry a more', 'S. Hurban Vajanský', 1879, 'Poézia', 'Slovenčina'],
  ['Letiace tiene', 'S. Hurban Vajanský', 1883, 'Novela', 'Slovenčina'],
  ['Koreň a výhonky', 'S. Hurban Vajanský', 1895, 'Román', 'Slovenčina'],
  ['Kotlín', 'S. Hurban Vajanský', 1901, 'Román', 'Slovenčina'],
  ['Babička', 'Božena Němcová', 1855, 'Próza', 'Čeština'],
  ['Divá Bára', 'Božena Němcová', 1856, 'Poviedky', 'Čeština'],
  ['Máj', 'Karel Hynek Mácha', 1836, 'Poézia', 'Čeština'],
  ['Kytica', 'Karel Jaromír Erben', 1853, 'Poézia', 'Čeština'],
  ['Malostranské poviedky', 'Jan Neruda', 1878, 'Poviedky', 'Čeština'],
  ['Kozmické piesne', 'Jan Neruda', 1878, 'Poézia', 'Čeština'],
  ['R. U. R.', 'Karel Čapek', 1920, 'Dráma', 'Čeština'],
  ['Továreň na absolútno', 'Karel Čapek', 1922, 'Román', 'Čeština'],
  ['Krakatit', 'Karel Čapek', 1924, 'Román', 'Čeština'],
  ['Hordubal', 'Karel Čapek', 1933, 'Román', 'Čeština'],
  ['Vojna s mlokmi', 'Karel Čapek', 1936, 'Román', 'Čeština'],
  ['Osudy dobrého vojaka Švejka', 'Jaroslav Hašek', 1921, 'Román', 'Čeština'],
  ['Staré povesti české', 'Alois Jirásek', 1894, 'Povesti', 'Čeština'],
  ['Temno', 'Alois Jirásek', 1915, 'Román', 'Čeština'],
  ['Labyrint sveta a raj srdca', 'Jan Amos Komenský', 1631, 'Filozofia', 'Čeština'],
  ['Premena', 'Franz Kafka', 1915, 'Novela', 'Nemčina'],
  ['Proces', 'Franz Kafka', 1925, 'Román', 'Nemčina'],
  ['Zámok', 'Franz Kafka', 1926, 'Román', 'Nemčina'],
  ['Biele noci', 'F. M. Dostojevskij', 1848, 'Novela', 'Ruština'],
  ['Zápisky z podzemia', 'F. M. Dostojevskij', 1864, 'Novela', 'Ruština'],
  ['Idiot', 'F. M. Dostojevskij', 1869, 'Román', 'Ruština'],
  ['Besy', 'F. M. Dostojevskij', 1872, 'Román', 'Ruština'],
  ['Bratia Karamazovovci', 'F. M. Dostojevskij', 1880, 'Román', 'Ruština'],
  ['Vojna a mier', 'Lev Nikolajevič Tolstoj', 1869, 'Román', 'Ruština'],
  ['Smrť Ivana Iľjiča', 'Lev Nikolajevič Tolstoj', 1886, 'Novela', 'Ruština'],
  ['Kreutzerova sonáta', 'Lev Nikolajevič Tolstoj', 1889, 'Novela', 'Ruština'],
  ['Vzkriesenie', 'Lev Nikolajevič Tolstoj', 1899, 'Román', 'Ruština'],
  ['Taras Buľba', 'Nikolaj Vasilievič Gogoľ', 1835, 'Novela', 'Ruština'],
  ['Revízor', 'Nikolaj Vasilievič Gogoľ', 1836, 'Dráma', 'Ruština'],
  ['Mŕtve duše', 'Nikolaj Vasilievič Gogoľ', 1842, 'Román', 'Ruština'],
  ['Plášť', 'Nikolaj Vasilievič Gogoľ', 1842, 'Poviedky', 'Ruština'],
  ['Poľovníkove zápisky', 'Ivan Sergejevič Turgenev', 1852, 'Poviedky', 'Ruština'],
  ['Prvá láska', 'Ivan Sergejevič Turgenev', 1860, 'Novela', 'Ruština'],
  ['Otcovia a deti', 'Ivan Sergejevič Turgenev', 1862, 'Román', 'Ruština'],
  ['Step', 'Anton Pavlovič Čechov', 1888, 'Novela', 'Ruština'],
  ['Čajka', 'Anton Pavlovič Čechov', 1896, 'Dráma', 'Ruština'],
  ['Ujo Váňa', 'Anton Pavlovič Čechov', 1897, 'Dráma', 'Ruština'],
  ['Tri sestry', 'Anton Pavlovič Čechov', 1901, 'Dráma', 'Ruština'],
  ['Boris Godunov', 'Alexander Puškin', 1831, 'Dráma', 'Ruština'],
  ['Piková dáma', 'Alexander Puškin', 1834, 'Poviedky', 'Ruština'],
  ['Kapitánova dcéra', 'Alexander Puškin', 1836, 'Román', 'Ruština'],
  ['Hrdina našich čias', 'Michail Jurievič Lermontov', 1840, 'Román', 'Ruština'],
  ['Oblomov', 'Ivan Alexandrovič Gončarov', 1859, 'Román', 'Ruština'],
  ['Na dne', 'Maxim Gorkij', 1902, 'Dráma', 'Ruština'],
  ['Matka', 'Maxim Gorkij', 1906, 'Román', 'Ruština'],
  ['Pani Bovaryová', 'Gustave Flaubert', 1857, 'Román', 'Francúzština'],
  ['Salambo', 'Gustave Flaubert', 1862, 'Román', 'Francúzština'],
  ['Citová výchova', 'Gustave Flaubert', 1869, 'Román', 'Francúzština'],
  ['Šagrénová koža', 'Honoré de Balzac', 1831, 'Román', 'Francúzština'],
  ['Eugénia Grandetová', 'Honoré de Balzac', 1833, 'Román', 'Francúzština'],
  ['Otec Goriot', 'Honoré de Balzac', 1835, 'Román', 'Francúzština'],
  ['Stratené ilúzie', 'Honoré de Balzac', 1837, 'Román', 'Francúzština'],
  ['Guľôčka', 'Guy de Maupassant', 1880, 'Poviedky', 'Francúzština'],
  ['Miláčik', 'Guy de Maupassant', 1885, 'Román', 'Francúzština'],
  ['Červený a čierny', 'Stendhal', 1830, 'Román', 'Francúzština'],
  ['Parmská kartúza', 'Stendhal', 1839, 'Román', 'Francúzština'],
  ['Chrám Matky Božej v Paríži', 'Victor Hugo', 1831, 'Román', 'Francúzština'],
  ['Bedári', 'Victor Hugo', 1862, 'Román', 'Francúzština'],
  ['Robotníci mora', 'Victor Hugo', 1866, 'Román', 'Francúzština'],
  ['Muž, ktorý sa smeje', 'Victor Hugo', 1869, 'Román', 'Francúzština'],
  ['Terézia Raquinová', 'Émile Zola', 1867, 'Román', 'Francúzština'],
  ['Zabijak', 'Émile Zola', 1877, 'Román', 'Francúzština'],
  ['Nana', 'Émile Zola', 1880, 'Román', 'Francúzština'],
  ['Germinal', 'Émile Zola', 1885, 'Román', 'Francúzština'],
  ['Traja mušketieri', 'Alexandre Dumas', 1844, 'Román', 'Francúzština'],
  ['Kráľovná Margot', 'Alexandre Dumas', 1845, 'Román', 'Francúzština'],
  ['Čierny tulipán', 'Alexandre Dumas', 1850, 'Román', 'Francúzština'],
  ['Päť týždňov v balóne', 'Jules Verne', 1863, 'Román', 'Francúzština'],
  ['Zo Zeme na Mesiac', 'Jules Verne', 1865, 'Román', 'Francúzština'],
  ['Deti kapitána Granta', 'Jules Verne', 1867, 'Román', 'Francúzština'],
  ['Cesta okolo sveta za osemdesiat dní', 'Jules Verne', 1873, 'Román', 'Francúzština'],
  ['Tajomný ostrov', 'Jules Verne', 1874, 'Román', 'Francúzština'],
  ['Cárov kuriér', 'Jules Verne', 1876, 'Román', 'Francúzština'],
  ['Pätnásťročný kapitán', 'Jules Verne', 1878, 'Román', 'Francúzština'],
  ['Mizantrop', 'Molière', 1666, 'Dráma', 'Francúzština'],
  ['Lakomec', 'Molière', 1668, 'Dráma', 'Francúzština'],
  ['Zdravý nemocný', 'Molière', 1673, 'Dráma', 'Francúzština'],
  ['Cid', 'Pierre Corneille', 1637, 'Dráma', 'Francúzština'],
  ['Faidra', 'Jean Racine', 1677, 'Dráma', 'Francúzština'],
  ['Candide', 'Voltaire', 1759, 'Novela', 'Francúzština'],
  ['O spoločenskej zmluve', 'Jean-Jacques Rousseau', 1762, 'Filozofia', 'Francúzština'],
  ['Eseje', 'Michel de Montaigne', 1580, 'Eseje', 'Francúzština'],
  ['Rozprava o metóde', 'René Descartes', 1637, 'Filozofia', 'Francúzština'],
  ['Myšlienky', 'Blaise Pascal', 1670, 'Filozofia', 'Francúzština'],
  ['Kvety zla', 'Charles Baudelaire', 1857, 'Poézia', 'Francúzština'],
  ['Cyrano z Bergeracu', 'Edmond Rostand', 1897, 'Dráma', 'Francúzština'],
  ['Manon Lescaut', 'Abbé Prévost', 1731, 'Román', 'Francúzština'],
  ['Nebezpečné známosti', 'Choderlos de Laclos', 1782, 'Román', 'Francúzština'],
  ['Listy z môjho mlyna', 'Alphonse Daudet', 1869, 'Poviedky', 'Francúzština'],
  ['Tartarin z Tarasconu', 'Alphonse Daudet', 1872, 'Román', 'Francúzština'],
  ['Fantóm opery', 'Gaston Leroux', 1910, 'Román', 'Francúzština'],
  ['Peter a Lucia', 'Romain Rolland', 1920, 'Novela', 'Francúzština'],
  ['Romeo a Júlia', 'William Shakespeare', 1597, 'Dráma', 'Angličtina'],
  ['Sen noci svätojánskej', 'William Shakespeare', 1600, 'Dráma', 'Angličtina'],
  ['Kupec benátsky', 'William Shakespeare', 1600, 'Dráma', 'Angličtina'],
  ['Othello', 'William Shakespeare', 1603, 'Dráma', 'Angličtina'],
  ['Macbeth', 'William Shakespeare', 1606, 'Dráma', 'Angličtina'],
  ['Kráľ Lear', 'William Shakespeare', 1606, 'Dráma', 'Angličtina'],
  ['Sonety', 'William Shakespeare', 1609, 'Poézia', 'Angličtina'],
  ['Búrka', 'William Shakespeare', 1611, 'Dráma', 'Angličtina'],
  ['Stratený raj', 'John Milton', 1667, 'Epos', 'Angličtina'],
  ['Robinson Crusoe', 'Daniel Defoe', 1719, 'Román', 'Angličtina'],
  ['Moll Flandersová', 'Daniel Defoe', 1722, 'Román', 'Angličtina'],
  ['Gulliverove cesty', 'Jonathan Swift', 1726, 'Román', 'Angličtina'],
  ['Rozum a cit', 'Jane Austenová', 1811, 'Román', 'Angličtina'],
  ['Emma', 'Jane Austenová', 1815, 'Román', 'Angličtina'],
  ['Opátstvo Northanger', 'Jane Austenová', 1817, 'Román', 'Angličtina'],
  ['Ivanhoe', 'Walter Scott', 1819, 'Román', 'Angličtina'],
  ['Oliver Twist', 'Charles Dickens', 1838, 'Román', 'Angličtina'],
  ['David Copperfield', 'Charles Dickens', 1850, 'Román', 'Angličtina'],
  ['Príbeh dvoch miest', 'Charles Dickens', 1859, 'Román', 'Angličtina'],
  ['Veľké nádeje', 'Charles Dickens', 1861, 'Román', 'Angličtina'],
  ['Agnes Greyová', 'Anne Brontëová', 1847, 'Román', 'Angličtina'],
  ['Jarmok márnosti', 'William Makepeace Thackeray', 1848, 'Román', 'Angličtina'],
  ['Žena v bielom', 'Wilkie Collins', 1860, 'Román', 'Angličtina'],
  ['Mesačný kameň', 'Wilkie Collins', 1868, 'Román', 'Angličtina'],
  ['Mlyn na rieke Floss', 'George Eliotová', 1860, 'Román', 'Angličtina'],
  ['Middlemarch', 'George Eliotová', 1871, 'Román', 'Angličtina'],
  ['Za zrkadlom', 'Lewis Carroll', 1871, 'Pre deti', 'Angličtina'],
  ['Podivný prípad doktora Jekylla a pána Hyda', 'R. L. Stevenson', 1886, 'Novela', 'Angličtina'],
  ['Štúdia v šarlátovej', 'Arthur Conan Doyle', 1887, 'Román', 'Angličtina'],
  ['Dobrodružstvá Sherlocka Holmesa', 'Arthur Conan Doyle', 1892, 'Poviedky', 'Angličtina'],
  ['Pes baskervillský', 'Arthur Conan Doyle', 1902, 'Román', 'Angličtina'],
  ['Stratený svet', 'Arthur Conan Doyle', 1912, 'Román', 'Angličtina'],
  ['Šťastný princ', 'Oscar Wilde', 1888, 'Rozprávky', 'Angličtina'],
  ['Traja muži v člne', 'Jerome Klapka Jerome', 1889, 'Román', 'Angličtina'],
  ['Tess z rodu d’Urbervillovcov', 'Thomas Hardy', 1891, 'Román', 'Angličtina'],
  ['Stroj času', 'Herbert George Wells', 1895, 'Román', 'Angličtina'],
  ['Ostrov doktora Moreaua', 'Herbert George Wells', 1896, 'Román', 'Angličtina'],
  ['Neviditeľný', 'Herbert George Wells', 1897, 'Román', 'Angličtina'],
  ['Vojna svetov', 'Herbert George Wells', 1898, 'Román', 'Angličtina'],
  ['Dracula', 'Bram Stoker', 1897, 'Román', 'Angličtina'],
  ['Srdce temnoty', 'Joseph Conrad', 1899, 'Novela', 'Angličtina'],
  ['Lord Jim', 'Joseph Conrad', 1900, 'Román', 'Angličtina'],
  ['Kim', 'Rudyard Kipling', 1901, 'Román', 'Angličtina'],
  ['Vietor vo vŕbach', 'Kenneth Grahame', 1908, 'Pre deti', 'Angličtina'],
  ['Peter Pan', 'James Matthew Barrie', 1911, 'Pre deti', 'Angličtina'],
  ['Pygmalion', 'George Bernard Shaw', 1913, 'Dráma', 'Angličtina'],
  ['Dublinčania', 'James Joyce', 1914, 'Poviedky', 'Angličtina'],
  ['Pani Dallowayová', 'Virginia Woolfová', 1925, 'Román', 'Angličtina'],
  ['K majáku', 'Virginia Woolfová', 1927, 'Román', 'Angličtina'],
  ['Posledný Mohykán', 'James Fenimore Cooper', 1826, 'Román', 'Angličtina'],
  ['Jama a kyvadlo', 'Edgar Allan Poe', 1842, 'Poviedky', 'Angličtina'],
  ['Zlatý chrobák', 'Edgar Allan Poe', 1843, 'Poviedky', 'Angličtina'],
  ['Šarlátové písmeno', 'Nathaniel Hawthorne', 1850, 'Román', 'Angličtina'],
  ['Biela veľryba', 'Herman Melville', 1851, 'Román', 'Angličtina'],
  ['Chalúpka strýka Toma', 'Harriet Beecher Stoweová', 1852, 'Román', 'Angličtina'],
  ['Walden', 'Henry David Thoreau', 1854, 'Eseje', 'Angličtina'],
  ['Steblá trávy', 'Walt Whitman', 1855, 'Poézia', 'Angličtina'],
  ['Dobrodružstvá Toma Sawyera', 'Mark Twain', 1876, 'Román', 'Angličtina'],
  ['Princ a bedár', 'Mark Twain', 1881, 'Román', 'Angličtina'],
  ['Dobrodružstvá Huckleberryho Finna', 'Mark Twain', 1884, 'Román', 'Angličtina'],
  ['Čarodejník z krajiny Oz', 'Lyman Frank Baum', 1900, 'Pre deti', 'Angličtina'],
  ['Volanie divočiny', 'Jack London', 1903, 'Román', 'Angličtina'],
  ['Morský vlk', 'Jack London', 1904, 'Román', 'Angličtina'],
  ['Biely tesák', 'Jack London', 1906, 'Román', 'Angličtina'],
  ['Martin Eden', 'Jack London', 1909, 'Román', 'Angličtina'],
  ['Anna zo Zeleného domu', 'Lucy Maud Montgomeryová', 1908, 'Román', 'Angličtina'],
  ['Tajomná záhrada', 'Frances Hodgson Burnettová', 1911, 'Pre deti', 'Angličtina'],
  ['Veľký Gatsby', 'Francis Scott Fitzgerald', 1925, 'Román', 'Angličtina'],
  ['Utrpenie mladého Werthera', 'Johann Wolfgang Goethe', 1774, 'Román', 'Nemčina'],
  ['Múdry Nathan', 'Gotthold Ephraim Lessing', 1779, 'Dráma', 'Nemčina'],
  ['Zbojníci', 'Friedrich Schiller', 1781, 'Dráma', 'Nemčina'],
  ['Úklady a láska', 'Friedrich Schiller', 1784, 'Dráma', 'Nemčina'],
  ['Viliam Tell', 'Friedrich Schiller', 1804, 'Dráma', 'Nemčina'],
  ['Kritika čistého rozumu', 'Immanuel Kant', 1781, 'Filozofia', 'Nemčina'],
  ['Rozprávky bratov Grimmovcov', 'Jacob a Wilhelm Grimmovci', 1812, 'Rozprávky', 'Nemčina'],
  ['Luskáčik a Myší kráľ', 'Ernst Theodor Amadeus Hoffmann', 1816, 'Rozprávky', 'Nemčina'],
  ['Kniha piesní', 'Heinrich Heine', 1827, 'Poézia', 'Nemčina'],
  ['Tak riekol Zarathustra', 'Friedrich Nietzsche', 1883, 'Filozofia', 'Nemčina'],
  ['Effi Briestová', 'Theodor Fontane', 1895, 'Román', 'Nemčina'],
  ['Buddenbrookovci', 'Thomas Mann', 1901, 'Román', 'Nemčina'],
  ['Šachová novela', 'Stefan Zweig', 1942, 'Novela', 'Nemčina'],
  ['Rozprávky', 'Hans Christian Andersen', 1835, 'Rozprávky', 'Dánčina'],
  ['Peer Gynt', 'Henrik Ibsen', 1867, 'Dráma', 'Nórčina'],
  ['Nora', 'Henrik Ibsen', 1879, 'Dráma', 'Nórčina'],
  ['Gösta Berling', 'Selma Lagerlöfová', 1891, 'Román', 'Švédčina'],
  ['Božská komédia', 'Dante Alighieri', 1321, 'Epos', 'Taliančina'],
  ['Dekameron', 'Giovanni Boccaccio', 1353, 'Poviedky', 'Taliančina'],
  ['Vladár', 'Niccolò Machiavelli', 1532, 'Filozofia', 'Taliančina'],
  ['Dobrodružstvá Pinocchia', 'Carlo Collodi', 1883, 'Pre deti', 'Taliančina'],
  ['Srdce', 'Edmondo De Amicis', 1886, 'Pre deti', 'Taliančina'],
  ['Don Quijote', 'Miguel de Cervantes', 1605, 'Román', 'Španielčina'],
  ['Život je sen', 'Pedro Calderón de la Barca', 1635, 'Dráma', 'Španielčina'],
  ['Quo vadis', 'Henryk Sienkiewicz', 1896, 'Román', 'Poľština'],
  ['Púšťou a pralesom', 'Henryk Sienkiewicz', 1911, 'Román', 'Poľština'],
  ['Pán Tadeáš', 'Adam Mickiewicz', 1834, 'Epos', 'Poľština'],
  ['Faraón', 'Bolesław Prus', 1897, 'Román', 'Poľština'],
  ['Tragédia človeka', 'Imre Madách', 1861, 'Dráma', 'Maďarčina'],
  ['Chlapci z Pavlovskej ulice', 'Ferenc Molnár', 1907, 'Román', 'Maďarčina'],
  ['Utópia', 'Thomas More', 1516, 'Filozofia', 'Latinčina'],
  ['Chvála bláznivosti', 'Erazmus Rotterdamský', 1511, 'Filozofia', 'Latinčina'],
  ['Prorok', 'Chalíl Džibrán', 1923, 'Poézia', 'Angličtina'],
];

const ORNAMENTS: readonly BindingOrnament[] = ['fillets', 'medallion', 'bands', 'corner', 'rosette', 'arch'];

export function computeBlockedRangesForShelf(
  config: BookcaseLayoutConfig,
  bayIndex: number,
  shelfIndex: number,
): BlockedRange[] {
  const halfW = config.dims.bayInnerWidth / 2 - 0.012;
  const blocked: BlockedRange[] = [];
  for (const curio of config.curioSlots) {
    if (curio.bay === bayIndex && curio.shelf === shelfIndex) {
      const rawC = -halfW + curio.width / 2 + curio.frac * Math.max(0, config.dims.bayInnerWidth - curio.width - 0.04);
      const cx = Math.max(-halfW + curio.width / 2, Math.min(halfW - curio.width / 2, rawC));
      blocked.push({
        min: cx - curio.width / 2 - 0.014,
        max: cx + curio.width / 2 + 0.014,
      });
    }
  }
  blocked.sort((a, b) => a.min - b.min);
  return blocked;
}

export function getFreeSegmentsForShelf(
  config: BookcaseLayoutConfig,
  bayIndex: number,
  shelfIndex: number,
): BlockedRange[] {
  const halfW = config.dims.bayInnerWidth / 2 - 0.012;
  const blocked = computeBlockedRangesForShelf(config, bayIndex, shelfIndex);
  const segments: BlockedRange[] = [];
  let cursor = -halfW;
  for (const b of blocked) {
    if (b.min - cursor > 0.045) segments.push({ min: cursor, max: b.min });
    cursor = Math.max(cursor, b.max);
  }
  if (halfW - cursor > 0.045) segments.push({ min: cursor, max: halfW });
  return segments;
}

function makeSeedDate(index: number): string {
  const day = 1 + (index % 28);
  const month = 1 + ((index * 3) % 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `2025-${pad(month)}-${pad(day)}`;
}

/**
 * Generates the authoritative initial catalog backing EVERY book in both bookcases.
 * Deterministic coordinates keep the approved Round 4 visual silhouette unchanged!
 */
export function createInitialLibraryCatalog(): {
  books: BookRecord[];
  initialSlots: Map<string, ComputedBookSlot>;
} {
  const books: BookRecord[] = [];
  const initialSlots = new Map<string, ComputedBookSlot>();

  const bookcaseOrder: BookcaseId[] = ['left', 'right'];
  let classicCursor = 0;
  let secondaryCursor = 0;
  let globalIdx = 0;

  for (const bookcaseId of bookcaseOrder) {
    const cfg = BOOKCASE_CONFIGS[bookcaseId];
    const placements = generateShelfBooks(cfg.seed, cfg.dims, cfg.displaySlots, cfg.curioSlots);

    // Track per-shelf order sequentially left-to-right
    const shelfCounters = new Map<string, number>();

    // Favor prominent middle eye-level shelves (2 & 3) and display books for featured classics
    const sortedForAssignment = [...placements].sort((a, b) => {
      const aScore = (a.kind === 'display' ? 0 : 1) * 10 + Math.abs(a.shelfIndex - 2.5);
      const bScore = (b.kind === 'display' ? 0 : 1) * 10 + Math.abs(b.shelfIndex - 2.5);
      if (aScore !== bScore) return aScore - bScore;
      return a.id - b.id;
    });

    const assignedMeta = new Map<number, { seed: ClassicSeed; featured: boolean }>();
    for (const p of sortedForAssignment) {
      if (classicCursor < CLASSIC_BOOKS_SEED.length) {
        assignedMeta.set(p.id, { seed: CLASSIC_BOOKS_SEED[classicCursor], featured: true });
        classicCursor++;
      } else {
        const sIdx = secondaryCursor++;
        const [title, author, year, genre, language] =
          SECONDARY_CATALOG[sIdx % SECONDARY_CATALOG.length];
        assignedMeta.set(p.id, {
          featured: false,
          seed: {
            title,
            author,
            description: '',
            year,
            genre,
            language,
            note: '',
            readingStatus: 'wishlist',
          },
        });
      }
    }

    // Group placements per shelf to compute clean visual order
    const byShelf = new Map<string, typeof placements>();
    for (const p of placements) {
      const key = `${p.bayIndex}:${p.shelfIndex}`;
      let list = byShelf.get(key);
      if (!list) {
        list = [];
        byShelf.set(key, list);
      }
      list.push(p);
    }

    for (const [key, list] of byShelf) {
      list.sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
      shelfCounters.set(key, 0);

      for (const p of list) {
        const order = shelfCounters.get(key) ?? 0;
        shelfCounters.set(key, order + 1);

        const id = `${bookcaseId}-b${p.bayIndex}-s${p.shelfIndex}-${p.id}`;
        const pal = BOOK_COVER_PALETTE[p.colorIndex % BOOK_COVER_PALETTE.length];
        const meta = assignedMeta.get(p.id)!;
        const bindingMat: BindingMaterial = pal.isCloth
          ? (p.colorIndex === 4 ? 'parchment' : p.colorIndex === 8 ? 'buckram' : 'cloth')
          : 'leather';

        const addedDate = makeSeedDate(globalIdx++);
        const isoTs = `${addedDate}T10:00:00.000Z`;
        const writtenDate = parseWrittenDate(String(meta.seed.year));
        const authors = normalizeAuthors(undefined, meta.seed.author);
        const notes: BookNote[] = meta.seed.note.trim()
          ? [{
              id: `${id}-note-1`,
              text: meta.seed.note.trim(),
              tags: [],
              kind: 'thought',
              createdAt: isoTs,
              updatedAt: isoTs,
            }]
          : [];
        const readHistory: ReadEventRecord[] = [];
        if (meta.seed.readingStatus === 'read') {
          const ev = parseReadEvent(addedDate.slice(0, 7), `${id}-read-1`);
          if (ev) {
            ev.impression = 'Zapísané zo zbierky Tichej čitárne.';
            readHistory.push(ev);
          }
        }

        const book: BookRecord = {
          id,
          title: meta.seed.title,
          authors,
          author: authors.join(', '),
          description: meta.seed.description,
          year: meta.seed.year,
          writtenDate,
          genre: meta.seed.genre,
          language: meta.seed.language,
          tags: meta.seed.tags,
          note: notes.map((n) => n.text).join('\n\n'),
          notes,
          readingStatus: normalizeReadingStatus(meta.seed.readingStatus),
          readHistory,
          provenance: {
            metadata: { source: 'human', updatedAt: isoTs },
          },
          binding: {
            color: pal.base,
            accentColor: pal.accent,
            textColor: pal.spineText,
            material: bindingMat,
            ornament: ORNAMENTS[p.ornamentVariant % ORNAMENTS.length],
            paletteIndex: p.colorIndex % BOOK_COVER_PALETTE.length,
            hasRaisedBands: p.hasRaisedBands,
            wornLevel: p.wornLevel,
          },
          dimensions: {
            thickness: p.width,
            height: p.height,
            depth: p.depth,
          },
          placement: {
            bookcaseId,
            bayIndex: p.bayIndex,
            shelfIndex: p.shelfIndex,
            order,
            mode: p.kind,
          },
          addedAt: addedDate,
          createdAt: isoTs,
          updatedAt: isoTs,
          isFeaturedClassic: meta.featured,
        };
        books.push(book);

        initialSlots.set(id, {
          bookId: id,
          bookcaseId,
          bayIndex: p.bayIndex,
          shelfIndex: p.shelfIndex,
          order,
          mode: p.kind,
          x: p.x,
          y: p.y,
          z: p.z,
          width: p.width,
          height: p.height,
          depth: p.depth,
          tiltZ: p.tiltZ,
          yawY: p.yawY,
        });
      }
    }
  }

  return { books, initialSlots };
}

/**
 * Computes usable horizontal width on a shelf after excluding reserved curios.
 */
export function getShelfAvailableWidth(
  bookcaseId: BookcaseId,
  bayIndex: number,
  shelfIndex: number,
): number {
  const cfg = BOOKCASE_CONFIGS[bookcaseId];
  const segments = getFreeSegmentsForShelf(cfg, bayIndex, shelfIndex);
  return segments.reduce((sum, s) => sum + (s.max - s.min), 0);
}

/**
 * Returns the horizontal footprint width occupied by a book on a shelf row.
 * Stacked books occupy stack width only on their bottom layer; standing/leaning/display use width.
 */
export function getBookShelfFootprint(book: BookRecord): number {
  return book.placement.mode === 'stacked' ? 0 : book.dimensions.thickness + 0.0025;
}

/**
 * Recomputes non-overlapping shelf slots for all books currently assigned to a single shelf bay.
 * Preserves existing slots for untouched initial layouts unless the shelf has been modified.
 */
export function computeShelfLayout(
  allBooks: readonly BookRecord[],
  shelf: ShelfKey,
  options: {
    excludeBookId?: string;
    gapAtOrder?: number;
    gapWidth?: number;
    baselineSlots?: ReadonlyMap<string, ComputedBookSlot>;
  } = {},
): ComputedBookSlot[] {
  const cfg = BOOKCASE_CONFIGS[shelf.bookcaseId];
  const shelfY = cfg.dims.shelfBottomYs[shelf.shelfIndex];
  const shelfFrontZ = cfg.dims.shelfDepth / 2;
  const segments = getFreeSegmentsForShelf(cfg, shelf.bayIndex, shelf.shelfIndex);

  const onShelf = allBooks
    .filter(
      (b) =>
        b.placement.bookcaseId === shelf.bookcaseId &&
        b.placement.bayIndex === shelf.bayIndex &&
        b.placement.shelfIndex === shelf.shelfIndex &&
        b.id !== options.excludeBookId,
    )
    .sort((a, b) => a.placement.order - b.placement.order);

  // If no modifications occurred and baselineSlots has every book (and no gap requested), keep exact Round 4 visual pose
  const hasGap = typeof options.gapAtOrder === 'number' && (options.gapWidth ?? 0) > 0;
  if (!hasGap && options.baselineSlots) {
    const allMatchBaseline = onShelf.every((b) => {
      const slot = options.baselineSlots!.get(b.id);
      return (
        slot &&
        slot.bookcaseId === shelf.bookcaseId &&
        slot.bayIndex === shelf.bayIndex &&
        slot.shelfIndex === shelf.shelfIndex &&
        slot.mode === b.placement.mode
      );
    });
    if (allMatchBaseline) {
      return onShelf.map((b) => ({ ...options.baselineSlots!.get(b.id)!, order: b.placement.order }));
    }
  }

  // Fallback / dynamic layout packing across free segments around curios
  const result: ComputedBookSlot[] = [];
  const gapW = hasGap ? Math.max(0.024, options.gapWidth ?? 0.032) : 0;
  const gapAt = hasGap ? (options.gapAtOrder ?? onShelf.length) : -1;

  // Keep stacked books stacked gracefully if untouched in baseline
  const stackedBooks: BookRecord[] = [];
  const rowBooks: BookRecord[] = [];
  for (const b of onShelf) {
    if (b.placement.mode === 'stacked' && options.baselineSlots?.has(b.id)) {
      stackedBooks.push(b);
    } else {
      rowBooks.push(b);
    }
  }

  for (const sb of stackedBooks) {
    const base = options.baselineSlots!.get(sb.id)!;
    result.push({ ...base, order: sb.placement.order });
  }

  // Reserve stacked footprint if any stacked books remain
  const activeSegments = segments.map((s) => ({ ...s }));
  if (stackedBooks.length > 0 && activeSegments.length > 0) {
    const minS = Math.min(...stackedBooks.map((b) => (options.baselineSlots!.get(b.id)!.x - b.dimensions.thickness / 2)));
    const maxS = Math.max(...stackedBooks.map((b) => (options.baselineSlots!.get(b.id)!.x + b.dimensions.thickness / 2)));
    for (let i = activeSegments.length - 1; i >= 0; i--) {
      const seg = activeSegments[i];
      if (maxS > seg.min && minS < seg.max) {
        const pieces: BlockedRange[] = [];
        if (minS - seg.min > 0.05) pieces.push({ min: seg.min, max: minS - 0.015 });
        if (seg.max - maxS > 0.05) pieces.push({ min: maxS + 0.015, max: seg.max });
        activeSegments.splice(i, 1, ...pieces);
      }
    }
  }

  let segIdx = 0;
  let cursor = activeSegments[0]?.min ?? -cfg.dims.bayInnerWidth / 2 + 0.012;
  let insertedGap = false;
  const rng = createRng(cfg.seed + shelf.bayIndex * 31 + shelf.shelfIndex * 17);

  for (let i = 0; i < rowBooks.length; i++) {
    const b = rowBooks[i];
    if (hasGap && !insertedGap && i >= gapAt) {
      cursor += gapW;
      insertedGap = true;
    }

    const base = options.baselineSlots?.get(b.id);
    const width = b.placement.mode === 'stacked' ? b.dimensions.thickness : b.dimensions.thickness;
    const step = width + 0.0025;

    while (segIdx < activeSegments.length && cursor + width > activeSegments[segIdx].max) {
      segIdx++;
      if (segIdx < activeSegments.length) cursor = activeSegments[segIdx].min;
    }

    // If out of segment space, softly tuck at right edge (should only occur when previewing a gap on near-full shelf)
    const maxSegEnd = activeSegments[activeSegments.length - 1]?.max ?? (cfg.dims.bayInnerWidth / 2 - 0.012);
    const clampedCenterX =
      segIdx < activeSegments.length
        ? cursor + width / 2
        : Math.min(maxSegEnd - width / 2, cursor + width / 2);

    const isDisplay = b.placement.mode === 'display';
    const z = base && !isDisplay
      ? base.z
      : isDisplay
        ? shelfFrontZ - 0.068
        : shelfFrontZ - b.dimensions.depth / 2 - (0.012 + rng() * 0.036);

    result.push({
      bookId: b.id,
      bookcaseId: shelf.bookcaseId,
      bayIndex: shelf.bayIndex,
      shelfIndex: shelf.shelfIndex,
      order: i,
      mode: b.placement.mode === 'stacked' ? 'standing' : b.placement.mode,
      x: clampedCenterX,
      y: shelfY,
      z,
      width,
      height: b.dimensions.height,
      depth: b.dimensions.depth,
      tiltZ: b.placement.mode === 'leaning' ? -0.14 : (base ? base.tiltZ * 0.5 : 0),
      yawY: base ? base.yawY : 0,
    });

    cursor += step;
  }

  return result;
}

/**
 * Checks whether `book` can physically fit onto `targetShelf` alongside the books already there.
 */
export function canFitBookOnShelf(
  allBooks: readonly BookRecord[],
  book: BookRecord,
  targetShelf: ShelfKey,
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
): { fits: boolean; freeWidth: number; neededWidth: number } {
  const cfg = BOOKCASE_CONFIGS[targetShelf.bookcaseId];
  const segments = getFreeSegmentsForShelf(cfg, targetShelf.bayIndex, targetShelf.shelfIndex);

  const others = allBooks.filter(
    (b) =>
      b.id !== book.id &&
      b.placement.bookcaseId === targetShelf.bookcaseId &&
      b.placement.bayIndex === targetShelf.bayIndex &&
      b.placement.shelfIndex === targetShelf.shelfIndex,
  );

  // Subtract stacked block footprint if present
  const activeSegments = segments.map((s) => ({ ...s }));
  const stacked = others.filter((b) => b.placement.mode === 'stacked' && baselineSlots?.has(b.id));
  if (stacked.length > 0 && activeSegments.length > 0) {
    const minS = Math.min(...stacked.map((b) => baselineSlots!.get(b.id)!.x - b.dimensions.thickness / 2));
    const maxS = Math.max(...stacked.map((b) => baselineSlots!.get(b.id)!.x + b.dimensions.thickness / 2));
    for (let i = activeSegments.length - 1; i >= 0; i--) {
      const seg = activeSegments[i];
      if (maxS > seg.min && minS < seg.max) {
        const pieces: BlockedRange[] = [];
        if (minS - seg.min > 0.05) pieces.push({ min: seg.min, max: minS - 0.015 });
        if (seg.max - maxS > 0.05) pieces.push({ min: maxS + 0.015, max: seg.max });
        activeSegments.splice(i, 1, ...pieces);
      }
    }
  }

  const rowOthers = others.filter((b) => !(b.placement.mode === 'stacked' && baselineSlots?.has(b.id)));
  const totalAvail = activeSegments.reduce((s, seg) => s + (seg.max - seg.min), 0);
  const used = rowOthers.reduce((s, b) => s + b.dimensions.thickness + 0.0025, 0);
  const freeWidth = Math.max(0, totalAvail - used);
  const neededWidth = book.dimensions.thickness + 0.006;

  // Also check shelf clear height
  const heightFits = book.dimensions.height <= cfg.dims.shelfClearHeight;

  return {
    fits: heightFits && freeWidth >= neededWidth,
    freeWidth,
    neededWidth,
  };
}

/**
 * Finds the best insertion order index on a shelf bay for a given local bay X coordinate.
 */
export function findNearestInsertSlot(
  shelfSlots: readonly ComputedBookSlot[],
  localX: number,
): { order: number; gapX: number } {
  const row = shelfSlots
    .filter((s) => s.mode !== 'stacked')
    .sort((a, b) => a.x - b.x);

  if (row.length === 0) {
    return { order: 0, gapX: 0 };
  }

  for (let i = 0; i < row.length; i++) {
    if (localX < row[i].x) {
      const prevRight = i > 0 ? row[i - 1].x + row[i - 1].width / 2 : row[i].x - row[i].width / 2 - 0.02;
      const currLeft = row[i].x - row[i].width / 2;
      return { order: i, gapX: (prevRight + currLeft) / 2 };
    }
  }
  const last = row[row.length - 1];
  return { order: row.length, gapX: last.x + last.width / 2 + 0.018 };
}

/**
 * Computes subtle neighbor shifting when a single book is hovered or picked out of its row.
 */
export function computeNeighborShifts(
  shelfSlots: readonly ComputedBookSlot[],
  activeBookId: string,
  amount = 0.007,
): Map<string, { shiftX: number; tiltZDelta: number }> {
  const shifts = new Map<string, { shiftX: number; tiltZDelta: number }>();
  const row = shelfSlots
    .filter((s) => s.mode !== 'stacked')
    .sort((a, b) => a.x - b.x);

  const idx = row.findIndex((s) => s.bookId === activeBookId);
  if (idx === -1) return shifts;

  if (idx > 0) {
    const left = row[idx - 1];
    shifts.set(left.bookId, { shiftX: -amount, tiltZDelta: 0.045 });
  }
  if (idx < row.length - 1) {
    const right = row[idx + 1];
    shifts.set(right.bookId, { shiftX: amount, tiltZDelta: -0.045 });
  }
  return shifts;
}

export type MoveBookResult =
  | { ok: true; books: BookRecord[]; movedTo: BookPlacementRef }
  | { ok: false; reason: 'not-found' | 'full'; books: BookRecord[]; freeWidth?: number; neededWidth?: number };

/**
 * Moves a book cleanly to a target bookcase/bay/shelf/order without mutating input array.
 * Rejects without modifying state if the target shelf is full!
 */
export function moveBookToSlot(
  allBooks: readonly BookRecord[],
  bookId: string,
  targetShelf: ShelfKey,
  targetOrder: number,
  baselineSlots?: ReadonlyMap<string, ComputedBookSlot>,
): MoveBookResult {
  const idx = allBooks.findIndex((b) => b.id === bookId);
  if (idx === -1) {
    return { ok: false, reason: 'not-found', books: [...allBooks] };
  }
  const book = allBooks[idx];
  const sameShelf =
    book.placement.bookcaseId === targetShelf.bookcaseId &&
    book.placement.bayIndex === targetShelf.bayIndex &&
    book.placement.shelfIndex === targetShelf.shelfIndex;

  if (!sameShelf) {
    const fit = canFitBookOnShelf(allBooks, book, targetShelf, baselineSlots);
    if (!fit.fits) {
      return {
        ok: false,
        reason: 'full',
        books: [...allBooks],
        freeWidth: fit.freeWidth,
        neededWidth: fit.neededWidth,
      };
    }
  }

  const next = allBooks.map((b) => ({
    ...b,
    placement: { ...b.placement },
  }));
  const moving = next[idx];

  // Re-index source shelf if changed
  const srcKey = `${moving.placement.bookcaseId}:${moving.placement.bayIndex}:${moving.placement.shelfIndex}`;
  const dstKey = `${targetShelf.bookcaseId}:${targetShelf.bayIndex}:${targetShelf.shelfIndex}`;

  const dstList = next
    .filter(
      (b) =>
        b.id !== bookId &&
        b.placement.bookcaseId === targetShelf.bookcaseId &&
        b.placement.bayIndex === targetShelf.bayIndex &&
        b.placement.shelfIndex === targetShelf.shelfIndex,
    )
    .sort((a, b) => a.placement.order - b.placement.order);

  const clampedOrder = Math.max(0, Math.min(dstList.length, targetOrder));
  moving.placement = {
    bookcaseId: targetShelf.bookcaseId,
    bayIndex: targetShelf.bayIndex,
    shelfIndex: targetShelf.shelfIndex,
    order: clampedOrder,
    mode: moving.placement.mode === 'stacked' && !sameShelf ? 'standing' : moving.placement.mode,
  };
  dstList.splice(clampedOrder, 0, moving);
  dstList.forEach((b, i) => {
    b.placement.order = i;
  });

  if (srcKey !== dstKey) {
    const srcList = next
      .filter(
        (b) =>
          b.placement.bookcaseId === book.placement.bookcaseId &&
          b.placement.bayIndex === book.placement.bayIndex &&
          b.placement.shelfIndex === book.placement.shelfIndex,
      )
      .sort((a, b) => a.placement.order - b.placement.order);
    srcList.forEach((b, i) => {
      b.placement.order = i;
    });
  }

  return {
    ok: true,
    books: next,
    movedTo: { ...moving.placement },
  };
}

export type ArrowDirection = 'left' | 'right' | 'up' | 'down';

/**
 * Pure keyboard navigation across books, bays, shelves, and both bookcases.
 */
export function getAdjacentBookId(
  allBooks: readonly BookRecord[],
  slots: ReadonlyMap<string, ComputedBookSlot>,
  currentBookId: string | null,
  dir: ArrowDirection,
): string | null {
  if (allBooks.length === 0) return null;
  if (!currentBookId || !slots.has(currentBookId)) {
    // Default to first featured classic on the left bookcase middle shelf
    const featured = allBooks.find((b) => b.isFeaturedClassic && b.placement.bookcaseId === 'left' && b.placement.shelfIndex === 2)
      ?? allBooks[0];
    return featured.id;
  }

  const cur = slots.get(currentBookId)!;
  const orderMap: Record<BookcaseId, number> = {
    left: 0,
    right: 2,
    'extra-1': 4,
    'extra-2': 6,
  };
  const globalOrder = (bc: BookcaseId, bay: number) => (orderMap[bc] ?? 8) + bay;

  if (dir === 'left' || dir === 'right') {
    const sameRow = Array.from(slots.values())
      .filter((s) => s.shelfIndex === cur.shelfIndex)
      .sort((a, b) => {
        const ga = globalOrder(a.bookcaseId, a.bayIndex);
        const gb = globalOrder(b.bookcaseId, b.bayIndex);
        if (ga !== gb) return ga - gb;
        return a.x - b.x;
      });
    const idx = sameRow.findIndex((s) => s.bookId === currentBookId);
    if (idx === -1) return currentBookId;
    const nextIdx = dir === 'right'
      ? Math.min(sameRow.length - 1, idx + 1)
      : Math.max(0, idx - 1);
    return sameRow[nextIdx].bookId;
  }

  // Up / Down: step to nearest book X on adjacent shelf inside same bookcase+bay
  const nextShelf = dir === 'up' ? cur.shelfIndex + 1 : cur.shelfIndex - 1;
  if (nextShelf < 0 || nextShelf >= DEFAULT_BOOKCASE_DIMS.shelfBottomYs.length) {
    return currentBookId;
  }
  const candidates = Array.from(slots.values()).filter(
    (s) => s.bookcaseId === cur.bookcaseId && s.bayIndex === cur.bayIndex && s.shelfIndex === nextShelf,
  );
  if (candidates.length === 0) return currentBookId;
  candidates.sort((a, b) => Math.abs(a.x - cur.x) - Math.abs(b.x - cur.x));
  return candidates[0].bookId;
}

/**
 * Steps target shelf/bay during keyboard move mode (`P`).
 */
export function getAdjacentShelfTarget(
  current: ShelfKey,
  dir: ArrowDirection,
  activeBookcases: readonly BookcaseId[] = ['left', 'right'],
): ShelfKey {
  const maxShelf = DEFAULT_BOOKCASE_DIMS.shelfBottomYs.length - 1;
  if (dir === 'up') {
    return { ...current, shelfIndex: Math.min(maxShelf, current.shelfIndex + 1) };
  }
  if (dir === 'down') {
    return { ...current, shelfIndex: Math.max(0, current.shelfIndex - 1) };
  }
  // Left / right across active bays
  const order: Array<{ bookcaseId: BookcaseId; bayIndex: number }> = [];
  for (const bcId of activeBookcases) {
    order.push({ bookcaseId: bcId, bayIndex: 0 });
    order.push({ bookcaseId: bcId, bayIndex: 1 });
  }
  const idx = order.findIndex((o) => o.bookcaseId === current.bookcaseId && o.bayIndex === current.bayIndex);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx = dir === 'right'
    ? Math.min(order.length - 1, safeIdx + 1)
    : Math.max(0, safeIdx - 1);
  return {
    bookcaseId: order[nextIdx].bookcaseId,
    bayIndex: order[nextIdx].bayIndex,
    shelfIndex: current.shelfIndex,
  };
}
