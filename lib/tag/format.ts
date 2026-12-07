/** CRM TAG — formatação pt-BR, R$ e fuso de São Paulo. */

export const TAG_TIMEZONE = 'America/Sao_Paulo';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL_COMPACT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const PERCENT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

export function formatBRL(value: number | null | undefined): string {
  return BRL.format(Number(value ?? 0));
}

export function formatBRLCompact(value: number | null | undefined): string {
  return BRL_COMPACT.format(Number(value ?? 0));
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—';
  return PERCENT.format(ratio);
}

/** Data (YYYY-MM-DD ou ISO) → DD/MM/AAAA. Datas puras não sofrem fuso. */
export function formatDateBR(value: string | null | undefined): string {
  if (!value) return '—';
  const pure = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (pure) return `${pure[3]}/${pure[2]}/${pure[1]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { timeZone: TAG_TIMEZONE });
}

/** Hoje em São Paulo, no formato YYYY-MM-DD. */
export function todaySP(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAG_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

/** Converte ISO/timestamp para a data (YYYY-MM-DD) em São Paulo. */
export function dateKeySP(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return todaySP(d);
}

/** Lê valor monetário digitado em pt-BR ("1.234,56", "1234.56", "R$ 10"). */
export function parseMoneyBR(input: string): number | null {
  const cleaned = input.replace(/[^\d,.-]/g, '').trim();
  if (!cleaned) return null;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
