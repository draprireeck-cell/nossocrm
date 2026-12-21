/**
 * PDF da lista de leads distribuídos a uma pessoa (Tag Saúde).
 * Leva só o necessário para o contato: nome e telefone, com espaço para anotar.
 * jsPDF é carregado sob demanda para não pesar no bundle inicial.
 */
export interface LeadPdfRow {
  name: string;
  phone: string | null;
  assignedOn: string; // YYYY-MM-DD
}

export function formatPhoneBR(phone: string | null | undefined): string {
  if (!phone) return '';
  const d = phone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone;
}

function dateBR(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function leadsPdfFileName(person: string, periodLabel: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  return `leads-${slug(person) || 'pessoa'}-${slug(periodLabel) || 'lista'}.pdf`;
}

export async function downloadLeadsPdf(opts: { person: string; periodLabel: string; rows: LeadPdfRow[] }) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const purple: [number, number, number] = [124, 58, 237];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...purple);
  doc.text('Tag Saúde · Leads do dia', 14, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text(`${opts.person} · ${opts.periodLabel} · ${opts.rows.length} leads`, 14, 25);

  autoTable(doc, {
    startY: 30,
    head: [['#', 'Nome', 'Telefone', 'Dia', 'Contato feito', 'Anotações']],
    body: opts.rows.map((r, i) => [String(i + 1), r.name, formatPhoneBR(r.phone), dateBR(r.assignedOn), '( )', '']),
    styles: { fontSize: 9, cellPadding: 2.2, valign: 'middle' },
    headStyles: { fillColor: purple, textColor: 255 },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 58 },
      2: { cellWidth: 32 },
      3: { cellWidth: 20 },
      4: { cellWidth: 22, halign: 'center' },
      5: { cellWidth: 'auto' },
    },
    alternateRowStyles: { fillColor: [250, 245, 255] },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140, 140, 140);
      doc.text(
        `Uso interno da equipe Tag Saúde. Não repasse esta lista. Página ${doc.getCurrentPageInfo().pageNumber} de ${pageCount}`,
        14,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(leadsPdfFileName(opts.person, opts.periodLabel));
}
