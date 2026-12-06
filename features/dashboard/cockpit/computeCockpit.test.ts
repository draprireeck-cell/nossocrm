import { describe, expect, it } from 'vitest';
import type { Activity, Contact, Deal } from '@/types';
import { computeCockpit } from './computeCockpit';

const NOW = new Date('2026-12-10T12:00:00');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const deal = (p: Partial<Deal>): Deal => ({
  id: p.id ?? 'd',
  title: p.title ?? 'Venda fictícia',
  contactId: 'c',
  boardId: 'b',
  value: 0,
  items: [],
  status: 's1',
  isWon: false,
  isLost: false,
  createdAt: daysAgo(30),
  updatedAt: daysAgo(1),
  lastStageChangeDate: daysAgo(1),
  probability: 50,
  priority: 'medium',
  owner: { name: '', avatar: '' },
  tags: [],
  ...p,
});

const act = (p: Partial<Activity>): Activity => ({
  id: p.id ?? 'a',
  dealId: '',
  dealTitle: '',
  type: 'CALL',
  title: 'Ligação fictícia',
  date: daysAgo(0),
  user: { name: '', avatar: '' },
  completed: false,
  ...p,
});

const contact = (p: Partial<Contact>): Contact => ({
  id: p.id ?? 'c',
  name: 'Lead Fictício',
  email: '',
  phone: '',
  status: 'ACTIVE',
  stage: 'LEAD',
  createdAt: daysAgo(5),
  ...p,
});

describe('computeCockpit', () => {
  const base = {
    stages: [{ id: 's1', label: 'Contato' }, { id: 's2', label: 'Proposta' }],
    members: [
      { id: 'v1', name: 'Vendedor Um', role: 'vendedor' },
      { id: 'v2', name: 'Vendedor Dois', role: 'vendedor' },
      { id: 'sec', name: 'Secretária', role: 'secretaria' },
    ],
    pendingTransfers: 2,
    now: NOW,
  };

  it('soma em aberto, previsão e funil por etapa', () => {
    const r = computeCockpit({
      ...base,
      deals: [
        deal({ id: '1', value: 100_000, status: 's1', probability: 10, ownerId: 'v1' }),
        deal({ id: '2', value: 300_000, status: 's2', probability: 50, ownerId: 'v2' }),
        deal({ id: '3', value: 50_000, isWon: true, closedAt: daysAgo(2) }),
      ],
      activities: [],
      contacts: [],
    });
    expect(r.kpis.openValue).toBe(400_000);
    expect(r.kpis.openCount).toBe(2);
    expect(r.kpis.forecast).toBe(160_000);
    expect(r.funnel.map(f => [f.label, f.count, f.value])).toEqual([['Contato', 1, 100_000], ['Proposta', 1, 300_000]]);
    expect(r.sellers.map(s => s.name)).toEqual(['Vendedor Dois', 'Vendedor Um']);
    expect(r.wonByMonth[5].value).toBe(50_000);
  });

  it('conversão de 90 dias e motivos de perda', () => {
    const r = computeCockpit({
      ...base,
      deals: [
        deal({ id: 'w', isWon: true, closedAt: daysAgo(10), value: 10 }),
        deal({ id: 'l1', isLost: true, closedAt: daysAgo(20), lossReason: 'Preço: acima do orçamento' }),
        deal({ id: 'l2', isLost: true, closedAt: daysAgo(30), lossReason: 'Preço' }),
        deal({ id: 'old', isWon: true, closedAt: daysAgo(200) }),
      ],
      activities: [],
      contacts: [],
    });
    expect(r.kpis.conversionRate).toBe(33);
    expect(r.conversion.topLossReasons[0]).toEqual(['Preço', 2]);
  });

  it('atrasos, risco, semana e leads', () => {
    const r = computeCockpit({
      ...base,
      deals: [
        deal({ id: 'x', value: 1000, ownerId: 'v1', lastStageChangeDate: daysAgo(30) }),
        deal({ id: 'y', value: 500, ownerId: 'v2' }),
      ],
      activities: [
        act({ id: 'late', dealId: 'x', date: daysAgo(2), ownerId: 'v1' }),
        act({ id: 'next', dealId: 'y', date: new Date(NOW.getTime() + 3_600_000).toISOString() }),
        act({ id: 'note', type: 'NOTE', date: daysAgo(3) }),
      ],
      contacts: [
        contact({ id: '1', ownerId: undefined }),
        contact({ id: '2', ownerId: 'v1', professionKind: 'medico', crmNumber: '123', crmUf: 'SP' }),
        contact({ id: '3', ownerId: 'v1', createdAt: daysAgo(60) }),
      ],
    });
    expect(r.kpis.overdue).toBe(1);
    expect(r.kpis.atRisk).toBe(1);
    expect(r.attention.find(a => a.kind === 'stagnant')?.count).toBe(1);
    expect(r.sellers.find(s => s.id === 'v1')?.overdue).toBe(1);
    expect(r.leads).toEqual({ new30: 2, waiting: 1, pendingTransfers: 2, crmToVerify: 1 });
    expect(r.week.find(d => d.isToday)?.pending).toBe(1);
    expect(r.actNow[0]).toMatchObject({ kind: 'overdue', id: 'late' });
  });
});
