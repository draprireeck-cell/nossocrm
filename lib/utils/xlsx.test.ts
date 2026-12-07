import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { looksLikeXlsx, readXlsxRows } from './xlsx';

/** Monta um ZIP mínimo (sem CRC — o leitor não o verifica). */
function buildZip(files: Record<string, string>, compress = true): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content, 'utf8');
    const data = compress ? deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(compress ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(compress ? 8 : 0, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += 30 + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

const workbook = `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const rels = `<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
const shared = `<sst><si><t>nome</t></si><si><t>especialidade</t></si><si><r><t>Dra. Ana </t></r><r><t>Souza</t></r></si><si><t>Ortopedia &amp; Trauma</t></si></sst>`;
const sheet = `<worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>telefone</t></is></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>47999990000</v></c></row>
<row r="3"></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>Dr. Bruno</t></is></c><c r="C4"><v>4733330000</v></c></row>
</sheetData></worksheet>`;

describe('readXlsxRows', () => {
  it('lê textos compartilhados, inline, números e colunas vazias', () => {
    const buf = buildZip({
      'xl/workbook.xml': workbook,
      'xl/_rels/workbook.xml.rels': rels,
      'xl/sharedStrings.xml': shared,
      'xl/worksheets/sheet1.xml': sheet,
    });
    expect(looksLikeXlsx(buf)).toBe(true);
    expect(readXlsxRows(buf)).toEqual([
      ['nome', 'especialidade', 'telefone'],
      ['Dra. Ana Souza', 'Ortopedia & Trauma', '47999990000'],
      ['Dr. Bruno', '', '4733330000'],
    ]);
  });

  it('aceita entradas sem compressão e sem workbook.xml', () => {
    const buf = buildZip({ 'xl/worksheets/sheet1.xml': sheet.replace(/t="s"/g, 't="str"') }, false);
    const rows = readXlsxRows(buf);
    expect(rows[0][2]).toBe('telefone');
    expect(rows).toHaveLength(3);
  });

  it('rejeita arquivos que não são ZIP', () => {
    const buf = Buffer.from('nome;email\nAna;ana@x.com');
    expect(looksLikeXlsx(buf)).toBe(false);
    expect(() => readXlsxRows(buf)).toThrow(/inválido/);
  });
});
