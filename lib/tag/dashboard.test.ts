import { describe, expect, it } from 'vitest';
import { computeTagDashboard, type DashboardInput } from './dashboard';

// Dados fictícios.
const input: DashboardInput = {
  sellers: [
    { id: 's1', name: 'Vendedor Um' },
    { id: 's2', name: 'Vendedor Dois' },
  ],
  products: [{ id: 'p1', name: 'Cota A' }],
  contacts: [
    { id: 'c1', name: 'Dr. A', createdAt: '2026-11-02T12:00:00Z', specialty: 'Ortopedia', source: 'Indicação' },
    { id: 'c2', name: 'Dra. B', createdAt: '2026-11-03T12:00:00Z', specialty: 'Dermatologia', source: 'Evento' },
    { id: 'c3', name: 'Dr. C', createdAt: '2026-12-01T12:00:00Z', specialty: 'Ortopedia', source: 'Indicação' },
    { id: 'c4', name: 'Dra. D', createdAt: '2026-12-02T12:00:00Z', specialty: null, source: null },
  ],
  deals: [
    // c1: venda concluída (contrato em 05/12)
    { id: 'd1', contactId: 'c1', ownerId: 's1', productId: 'p1', value: 100_000, stageOrder: 4, isWon: false, isLost: false,
      createdAt: '2026-11-05T12:00:00Z', lastStageChangeAt: '2026-12-05T12:00:00Z', contractSignedOn: '2026-12-05' },
    // c2: em negociação, parada desde 01/11
    { id: 'd2', contactId: 'c2', ownerId: 's2', productId: 'p1', value: 100_000, stageOrder: 2, isWon: false, isLost: false,
      createdAt: '2026-11-04T12:00:00Z', lastStageChangeAt: '2026-11-04T12:00:00Z', contractSignedOn: null },
    // c3: perdida antes, ativa agora em Contato
    { id: 'd3', contactId: 'c3', ownerId: 's1', productId: 'p1', value: 100_000, stageOrder: 1, isWon: false, isLost: true,
      createdAt: '2026-12-01T12:00:00Z', lastStageChangeAt: '2026-12-01T12:00:00Z', contractSignedOn: null },
    { id: 'd4', contactId: 'c3', ownerId: 's2', productId: 'p1', value: 100_000, stageOrder: 0, isWon: false, isLost: false,
      createdAt: '2026-12-03T12:00:00Z', lastStageChangeAt: '2026-12-03T12:00:00Z', contractSignedOn: null },
  ],
  installments: [
    { dealId: 'd1', amount: 50_000, paidAmount: 50_000, paidOn: '2026-12-06' },
    { dealId: 'd1', amount: 50_000, paidAmount: null, paidOn: null },
  ],
  commissions: [{ dealId: 'd1', sellerId: 's1', amount: 2500, status: 'pendente', generatedAt: '2026-12-06T15:00:00Z' }],
  activities: [
    { dealId: 'd2', ownerId: 's2', date: '2026-12-01T12:00:00Z', completed: false },
    { dealId: 'd1', ownerId: 's1', date: '2026-11-06T12:00:00Z', completed: true },
  ],
  pendingRequests: 2,
};

const now = new Date('2026-12-07T15:00:00Z');

describe('computeTagDashboard', () => {
  it('funil, valores e pendências sem filtros', () => {
    const r = computeTagDashboard(input, { staleDays: 7, now });
    expect(r.funnel).toEqual({
      registered: 4,
      newInPeriod: 4,
      awaitingAssignment: 1,
      noContact: 1,
      inService: 1,
      negotiating: 1,
      proposals: 2,
      sales: 1,
      lost: 1,
    });
    expect(r.values).toEqual({ sold: 100_000, received: 50_000, receivable: 50_000 });
    expect(r.commissions).toEqual({ generated: 2500, pending: 2500, paid: 0 });
    expect(r.pendencies).toEqual({ overdueActivities: 1, staleLeads: 1, pendingRequests: 2 });
    expect(r.staleList[0]).toMatchObject({ contactName: 'Dra. B', sellerName: 'Vendedor Dois', days: 33 });
    expect(r.conversion).toBeCloseTo(1 / 4);
  });

  it('filtro de período usa a data certa de cada indicador', () => {
    const r = computeTagDashboard(input, { from: '2026-12-01', to: '2026-12-31', staleDays: 7, now });
    expect(r.funnel.newInPeriod).toBe(2);
    expect(r.funnel.sales).toBe(1); // contrato assinado em dezembro
    expect(r.values.received).toBe(50_000);
    expect(r.funnel.lost).toBe(1); // d3 criada em dezembro
  });

  it('filtros de vendedor e especialidade', () => {
    const s1 = computeTagDashboard(input, { sellerId: 's1', staleDays: 7, now });
    expect(s1.values.sold).toBe(100_000);
    expect(s1.bySeller).toHaveLength(1);
    expect(s1.bySeller[0]).toMatchObject({ sales: 1, receivedValue: 50_000, commissionPending: 2500 });

    const derm = computeTagDashboard(input, { specialty: 'Dermatologia', staleDays: 7, now });
    expect(derm.funnel.registered).toBe(1);
    expect(derm.values.sold).toBe(0);
    expect(derm.options.specialties).toEqual(['Dermatologia', 'Ortopedia']);
  });

  it('filtro por situação', () => {
    const r = computeTagDashboard(input, { situation: 'aguardando', staleDays: 7, now });
    expect(r.funnel.registered).toBe(1);
    const won = computeTagDashboard(input, { situation: 'concluida', staleDays: 7, now });
    expect(won.funnel.registered).toBe(1);
    expect(won.values.sold).toBe(100_000);
  });
});
