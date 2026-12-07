import 'server-only';
import { inflateRawSync } from 'node:zlib';

/**
 * Leitor mínimo de planilhas Excel (.xlsx) — somente leitura da primeira aba.
 *
 * Um .xlsx é um ZIP com XML (Office Open XML). Este leitor cobre o que a
 * importação de leads precisa: textos (shared/inline strings), números e
 * booleanos. Fórmulas são lidas pelo último valor calculado. Sem dependências.
 */

const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // proteção contra "zip bomb"

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipEntries(buf: Buffer): Map<string, ZipEntry> {
  // End Of Central Directory: assinatura 0x06054b50, nos últimos ~64KB.
  const minEocd = Math.max(0, buf.length - 65_557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minEocd; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Arquivo Excel inválido (estrutura ZIP não encontrada).');

  const entryCount = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();

  for (let i = 0; i < entryCount; i += 1) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) throw new Error('Arquivo Excel corrompido.');
    const method = buf.readUInt16LE(ptr + 10);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const uncompressedSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    entries.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readEntry(buf: Buffer, entry: ZipEntry): string {
  const off = entry.localHeaderOffset;
  if (buf.readUInt32LE(off) !== 0x04034b50) throw new Error('Arquivo Excel corrompido.');
  const nameLen = buf.readUInt16LE(off + 26);
  const extraLen = buf.readUInt16LE(off + 28);
  const start = off + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + entry.compressedSize);

  if (entry.uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
    throw new Error('Planilha muito grande para importar.');
  }
  if (entry.method === 0) return data.toString('utf8');
  if (entry.method === 8) {
    return inflateRawSync(data, { maxOutputLength: MAX_UNCOMPRESSED_BYTES }).toString('utf8');
  }
  throw new Error('Compressão da planilha não suportada.');
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}

/** Concatena todos os <t>…</t> de um trecho (rich text tem vários runs). */
function textOf(fragment: string): string {
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment))) out += m[1] ?? '';
  return decodeXml(out);
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function firstSheetPath(entries: Map<string, ZipEntry>, buf: Buffer): string {
  const wb = entries.get('xl/workbook.xml');
  const rels = entries.get('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const wbXml = readEntry(buf, wb);
    const relsXml = readEntry(buf, rels);
    const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wbXml)?.[1];
    if (rid) {
      const relRe = /<Relationship\b[^>]*>/g;
      let m: RegExpExecArray | null;
      while ((m = relRe.exec(relsXml))) {
        const tag = m[0];
        if (new RegExp(`\\bId="${rid}"`).test(tag)) {
          const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
          if (target) {
            const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
            if (entries.has(path)) return path;
          }
        }
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  const any = [...entries.keys()].find((k) => k.startsWith('xl/worksheets/') && k.endsWith('.xml'));
  if (!any) throw new Error('A planilha não possui abas.');
  return any;
}

/** true se o conteúdo parece um ZIP (assinatura "PK\x03\x04"). */
export function looksLikeXlsx(buf: Buffer): boolean {
  return buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
}

/**
 * Lê a primeira aba e devolve as linhas como texto (células vazias => '').
 * Linhas totalmente vazias são descartadas.
 */
export function readXlsxRows(input: ArrayBuffer | Buffer): string[][] {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const entries = readZipEntries(buf);

  const shared: string[] = [];
  const sst = entries.get('xl/sharedStrings.xml');
  if (sst) {
    const xml = readEntry(buf, sst);
    const siRe = /<si>([\s\S]*?)<\/si>|<si\/>/g;
    let m: RegExpExecArray | null;
    while ((m = siRe.exec(xml))) shared.push(textOf(m[1] ?? ''));
  }

  const sheetPath = firstSheetPath(entries, buf);
  const sheetXml = readEntry(buf, entries.get(sheetPath)!);

  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(sheetXml))) {
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    let nextCol = 0;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1] ?? '';
      const inner = cm[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const col = ref ? columnIndex(ref) : nextCol;
      nextCol = col + 1;
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];

      let value = '';
      if (type === 's') value = raw !== undefined ? shared[Number(raw)] ?? '' : '';
      else if (type === 'inlineStr') value = textOf(inner);
      else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
      else if (raw !== undefined) value = decodeXml(raw);

      while (cells.length < col) cells.push('');
      cells[col] = value.trim();
    }
    if (cells.some((c) => c !== '')) rows.push(cells);
  }
  return rows;
}
