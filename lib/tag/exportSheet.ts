/**
 * CRM TAG — exportação de tabelas para planilha (CSV compatível com Excel pt-BR)
 * e compartilhamento pelo WhatsApp.
 */
export type SheetCell = string | number | null | undefined;

function escapeCell(value: SheetCell): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'number' ? value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : String(value);
  // Evita fórmulas injetadas ao abrir no Excel.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** CSV com separador ";" e BOM (acentuação correta no Excel em português). */
export function buildCsv(header: string[], rows: SheetCell[][]): string {
  const lines = [header, ...rows].map((r) => r.map(escapeCell).join(';'));
  return '﻿' + lines.join('\r\n');
}

export function sheetFile(fileName: string, csv: string): File {
  return new File([csv], fileName, { type: 'text/csv;charset=utf-8' });
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compartilha a planilha pelo WhatsApp. No celular, usa o compartilhamento do
 * sistema com o arquivo anexado; no computador, baixa a planilha e abre o
 * WhatsApp com a mensagem (o arquivo é anexado manualmente).
 */
export async function shareSheetOnWhatsApp(file: File, message: string): Promise<'shared' | 'fallback'> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: message, title: file.name });
      return 'shared';
    } catch {
      // usuário cancelou ou o app não aceitou: cai no modo alternativo
    }
  }
  downloadFile(file);
  window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  return 'fallback';
}
