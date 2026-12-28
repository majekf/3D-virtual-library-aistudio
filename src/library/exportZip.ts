import JSZip from 'jszip';
import {
  BOOK_NOTE_KIND_LABELS,
  READING_STATUS_LABELS,
  syncBookDerivedFields,
  type BookRecord,
  type ExtraBookcaseId,
} from './bookModel';
import { formatWrittenDateSummary } from './dateParser';
import {
  LIBRARY_SCHEMA_VERSION,
  parseAndValidateImportBundle,
  type LibraryExportBundle,
  type ValidatedImportPayload,
} from './libraryStorage';

function slugifyFilename(title: string, id: string): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeId = id.replace(/[^a-z0-9_-]/gi, '').slice(0, 16);
  return `${clean || 'kniha'}-${safeId || 'zaznam'}`;
}

function escapeYaml(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function renderBookToMarkdown(book: BookRecord, coverFileName?: string): string {
  const authors = book.authors?.length ? book.authors : (book.author ? [book.author] : []);
  const written = book.writtenDate
    ? formatWrittenDateSummary(book.writtenDate)
    : typeof book.year === 'number'
      ? String(book.year)
      : '';

  const fm: string[] = [
    '---',
    `id: ${escapeYaml(book.id)}`,
    `title: ${escapeYaml(book.title)}`,
  ];
  if (authors.length > 0) {
    fm.push(`authors: [${authors.map(escapeYaml).join(', ')}]`);
  }
  if (written) fm.push(`written: ${escapeYaml(written)}`);
  if (book.genre) fm.push(`genre: ${escapeYaml(book.genre)}`);
  if (book.language) fm.push(`language: ${escapeYaml(book.language)}`);
  if (book.isbn) fm.push(`isbn: ${escapeYaml(book.isbn)}`);
  fm.push(`status: ${escapeYaml(READING_STATUS_LABELS[book.readingStatus] ?? book.readingStatus)}`);
  if (typeof book.rating === 'number') fm.push(`rating: ${book.rating}`);
  if (book.tags && book.tags.length > 0) {
    fm.push(`tags: [${book.tags.map(escapeYaml).join(', ')}]`);
  }
  if (coverFileName) {
    fm.push(`cover: ${escapeYaml(`../obalky/${coverFileName}`)}`);
  }
  fm.push('---', '', `# ${book.title}`, '');

  if (authors.length > 0) {
    fm.push(`**Autori:** ${authors.join(', ')}  `);
  }
  if (written) {
    fm.push(`**Doba napísania:** ${written}  `);
  }
  if (book.genre) {
    fm.push(`**Žáner:** ${book.genre}  `);
  }
  fm.push('');

  if (book.description?.trim()) {
    fm.push('## Popis', '', book.description.trim(), '');
  }

  if (book.content?.summary?.trim() || (book.content?.chapters.length ?? 0) > 0) {
    fm.push('## Obsah a kapitoly', '');
    if (book.content?.summary?.trim()) {
      fm.push(book.content.summary.trim(), '');
    }
    for (const ch of book.content?.chapters ?? []) {
      fm.push(`### ${ch.title || 'Kapitola'}`, '');
      if (ch.text.trim()) fm.push(ch.text.trim(), '');
    }
  }

  if (book.notes.length > 0) {
    fm.push('## Poznámky', '');
    for (const note of book.notes) {
      const kind = BOOK_NOTE_KIND_LABELS[note.kind] ?? 'Myšlienka';
      const head = note.title ? `${note.title} (${kind})` : kind;
      const meta = [note.location, note.tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join(' · ');
      fm.push(`### ${head}`, '');
      if (meta) fm.push(`*${meta}*`, '');
      fm.push(note.text.trim(), '');
    }
  }

  if (book.readHistory.length > 0) {
    fm.push('## História čítania', '');
    for (const ev of book.readHistory) {
      fm.push(`- **${ev.raw}**${ev.impression ? ` — ${ev.impression}` : ''}`);
    }
    fm.push('');
  }

  return fm.join('\n');
}

function extensionForMime(mime: string): string {
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  return 'bin';
}

export async function buildLibraryExportZip(
  books: readonly BookRecord[],
  extraBookcases: readonly ExtraBookcaseId[],
  covers: ReadonlyMap<string, Blob>,
): Promise<Uint8Array> {
  const zip = new JSZip();
  const booksDir = zip.folder('knihy');
  const coversDir = zip.folder('obalky');

  const coverMap = new Map<string, string>();
  for (const book of books) {
    const coverBlob = covers.get(book.id);
    let coverFileName: string | undefined;
    if (coverBlob && coversDir) {
      const ext = extensionForMime(coverBlob.type);
      coverFileName = `${slugifyFilename(book.title, book.id)}.${ext}`;
      const ab = await coverBlob.arrayBuffer();
      coversDir.file(coverFileName, new Uint8Array(ab));
      coverMap.set(book.id, coverFileName);
    }
    if (booksDir) {
      const mdName = `${slugifyFilename(book.title, book.id)}.md`;
      booksDir.file(mdName, renderBookToMarkdown(book, coverFileName));
    }
  }

  // Keep zaloha.json self-contained with covers embedded (compatible with .json import too)
  const serializedCovers: Record<string, string> = {};
  for (const [id, blob] of covers) {
    if (!books.some((b) => b.id === id)) continue;
    const ab = await blob.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    serializedCovers[id] = `data:${blob.type || 'image/webp'};base64,${b64}`;
  }

  const bundle: LibraryExportBundle = {
    app: 'ticha-citaren',
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    extraBookcases: [...extraBookcases],
    books: books.map((b) => ({
      ...syncBookDerivedFields(b),
      coverUrl: undefined,
      hasCustomCover: Boolean(serializedCovers[b.id] || coverMap.has(b.id)),
    })),
    covers: serializedCovers,
  };

  zip.file('zaloha.json', JSON.stringify(bundle, null, 2));
  zip.file(
    'CITAT_MA.txt',
    [
      'Tichá čitáreň — Záloha knižnice',
      `Exportované: ${bundle.exportedAt}`,
      `Počet kníh: ${books.length}`,
      '',
      'Štruktúra archívu:',
      '- zaloha.json : úplná strojová záloha na spätný import do aplikácie',
      '- knihy/*.md  : čitateľné poznámky, obsahy a údaje v čistom formáte Markdown',
      '- obalky/*    : nahrané alebo vygenerované obálky kníh',
    ].join('\n'),
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function parseAndValidateImportZip(bytes: ArrayBuffer | Uint8Array): Promise<ValidatedImportPayload> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('Súbor nie je platný ZIP archív. Aktuálna zbierka zostala nedotknutá.');
  }

  const jsonFile = zip.file('zaloha.json');
  if (!jsonFile) {
    throw new Error('V ZIP archíve chýba súbor zaloha.json.');
  }

  const rawJson = await jsonFile.async('string');
  return parseAndValidateImportBundle(rawJson);
}
