import { describe, expect, it } from 'vitest';
import { ALERT_DEFAULTS, buildAlertEmail, isValidEmail, mergeAlertRules } from './alerts';

describe('mergeAlertRules', () => {
  it('usa o padrão quando nada foi gravado', () => {
    expect(mergeAlertRules(null)).toEqual(ALERT_DEFAULTS);
  });

  it('sobrepõe chave a chave e descarta valores inválidos', () => {
    const r = mergeAlertRules({
      lead_parado: { days: 5, to: ['gestor', 'hacker'] },
      parcela_vencida: { enabled: false },
      resumo_diario: { days: 3 },
    });
    expect(r.lead_parado.days).toBe(5);
    expect(r.lead_parado.escalate_days).toBe(7);
    expect(r.lead_parado.to).toEqual(['gestor']);
    expect(r.parcela_vencida.enabled).toBe(false);
    expect(r.resumo_diario.days).toBeUndefined();
  });

  it('limita prazos fora da faixa', () => {
    expect(mergeAlertRules({ lead_parado: { days: 0 } }).lead_parado.days).toBe(3);
  });
});

describe('isValidEmail', () => {
  it('valida formato básico', () => {
    expect(isValidEmail('alertas@exemplo.com')).toBe(true);
    expect(isValidEmail('invalido')).toBe(false);
  });
});

describe('buildAlertEmail', () => {
  it('escapa HTML e monta link absoluto', () => {
    const m = buildAlertEmail({
      title: 'Lead <b>parado</b>',
      message: 'Dr. Fictício & cia',
      link: '/boards',
      appUrl: 'https://crm.exemplo.com/',
      senderName: 'CRM TAG',
    });
    expect(m.subject).toBe('[CRM TAG] Lead <b>parado</b>');
    expect(m.html).toContain('Lead &lt;b&gt;parado&lt;/b&gt;');
    expect(m.html).toContain('Dr. Fictício &amp; cia');
    expect(m.html).toContain('https://crm.exemplo.com/boards');
    expect(m.text).toContain('https://crm.exemplo.com/boards');
  });

  it('não gera link para destinos externos', () => {
    const m = buildAlertEmail({ title: 't', message: 'm', link: 'https://mal.com', appUrl: 'https://crm.exemplo.com', senderName: 'X' });
    expect(m.html).not.toContain('mal.com');
  });
});
