/**
 * Alertas automáticos da régua TAG (P11).
 *
 * O banco gera os alertas (private.tag_run_alerts, a cada 15 min via pg_cron).
 * Este módulo descreve os eventos para a tela de Configurações e monta o
 * e-mail enviado pelo despachante (/api/cron/tag-alerts).
 */

export type AlertRole = 'gestor' | 'secretaria' | 'vendedor';

export type AlertKey =
  | 'lead_direcionado'
  | 'solicitacao_pendente'
  | 'lead_parado'
  | 'atividade_vencida'
  | 'parcela_a_vencer'
  | 'parcela_vencida'
  | 'comissao_gerada'
  | 'resumo_diario';

export interface AlertRule {
  enabled: boolean;
  to: AlertRole[];
  days?: number;
  escalate_days?: number;
  escalate_to?: AlertRole[];
  remind_hours?: number;
}

export type AlertRules = Record<AlertKey, AlertRule>;

/** Espelha private.tag_alert_defaults() — manter os dois em sincronia. */
export const ALERT_DEFAULTS: AlertRules = {
  lead_direcionado: { enabled: true, to: ['vendedor'] },
  solicitacao_pendente: { enabled: true, remind_hours: 24, to: ['gestor'] },
  lead_parado: { enabled: true, days: 2, escalate_days: 4, to: ['vendedor'], escalate_to: ['gestor'] },
  atividade_vencida: { enabled: true, to: ['vendedor'] },
  parcela_a_vencer: { enabled: true, days: 3, to: ['gestor', 'secretaria'] },
  parcela_vencida: { enabled: true, to: ['gestor', 'secretaria'] },
  comissao_gerada: { enabled: true, to: ['vendedor', 'gestor'] },
  resumo_diario: { enabled: true, to: ['gestor'] },
};

export const ALERT_KEYS = Object.keys(ALERT_DEFAULTS) as AlertKey[];

export const ALERT_META: Record<AlertKey, { label: string; when: string; roles: AlertRole[] }> = {
  lead_direcionado: { label: 'Lead direcionado', when: 'Na hora', roles: ['vendedor', 'gestor'] },
  solicitacao_pendente: { label: 'Solicitação de direcionamento pendente', when: 'Na hora + lembrete', roles: ['gestor'] },
  lead_parado: { label: 'Lead parado na mesma etapa', when: 'Após N dias', roles: ['vendedor', 'gestor'] },
  atividade_vencida: { label: 'Atividades vencidas', when: 'Diário', roles: ['vendedor', 'gestor'] },
  parcela_a_vencer: { label: 'Parcela a vencer', when: 'N dias antes', roles: ['gestor', 'secretaria', 'vendedor'] },
  parcela_vencida: { label: 'Parcelas vencidas', when: 'Diário', roles: ['gestor', 'secretaria'] },
  comissao_gerada: { label: 'Comissão gerada', when: 'Na hora', roles: ['vendedor', 'gestor'] },
  resumo_diario: { label: 'Resumo do dia', when: 'Diário (dias úteis)', roles: ['gestor'] },
};

export const ROLE_LABELS: Record<AlertRole, string> = {
  gestor: 'Gestor',
  secretaria: 'Operacional',
  vendedor: 'Vendedor responsável',
};

const ROLES: AlertRole[] = ['gestor', 'secretaria', 'vendedor'];

function cleanRoles(value: unknown, fallback: AlertRole[]): AlertRole[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter((r): r is AlertRole => ROLES.includes(r as AlertRole));
}

function cleanInt(value: unknown, fallback: number | undefined, min: number, max: number): number | undefined {
  if (fallback === undefined) return undefined;
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/** Mescla as regras gravadas com o padrão, chave a chave (igual ao banco). */
export function mergeAlertRules(stored: unknown): AlertRules {
  const src = stored && typeof stored === 'object' ? (stored as Record<string, Partial<AlertRule>>) : {};
  const out = {} as AlertRules;
  for (const key of ALERT_KEYS) {
    const d = ALERT_DEFAULTS[key];
    const s = src[key] && typeof src[key] === 'object' ? src[key] : {};
    out[key] = {
      ...d,
      enabled: typeof s.enabled === 'boolean' ? s.enabled : d.enabled,
      to: cleanRoles(s.to, d.to),
      days: cleanInt(s.days, d.days, 1, 90),
      escalate_days: cleanInt(s.escalate_days, d.escalate_days, 1, 180),
      escalate_to: d.escalate_to ? cleanRoles(s.escalate_to, d.escalate_to) : undefined,
      remind_hours: cleanInt(s.remind_hours, d.remind_hours, 1, 168),
    };
  }
  return out;
}

export function isValidEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** E-mail sóbrio (grafite/branco), com link para a tela do alerta. */
export function buildAlertEmail(input: {
  title: string;
  message: string;
  link?: string | null;
  appUrl?: string | null;
  senderName: string;
}): { subject: string; html: string; text: string } {
  const base = (input.appUrl ?? '').replace(/\/+$/, '');
  const href = input.link && base && input.link.startsWith('/') ? `${base}${input.link}` : null;
  const subject = `[${input.senderName}] ${input.title}`.slice(0, 200);
  const text = [input.title, '', input.message, href ? `\nAbrir no CRM: ${href}` : ''].join('\n').trim();
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f6f5f3;font-family:Arial,Helvetica,sans-serif;color:#2b2b2b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e7e4df;border-radius:12px">
<tr><td style="padding:24px 28px 8px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8a8580">${escapeHtml(input.senderName)}</td></tr>
<tr><td style="padding:0 28px;font-size:20px;font-weight:bold;color:#1f1f1f">${escapeHtml(input.title)}</td></tr>
<tr><td style="padding:12px 28px 20px;font-size:15px;line-height:1.5">${escapeHtml(input.message)}</td></tr>
${href ? `<tr><td style="padding:0 28px 28px"><a href="${escapeHtml(href)}" style="display:inline-block;background:#1f1f1f;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">Abrir no CRM</a></td></tr>` : ''}
</table>
<p style="font-size:11px;color:#9a958f;margin:16px 0 0">Alerta automático. Para alterar, acesse Configurações → Alertas.</p>
</td></tr></table></body></html>`;
  return { subject, html, text };
}
