import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'node:fs';

// Dados inteiramente fictícios.
const now = Date.now();
const iso = (d: number) => new Date(now + d * 86_400_000).toISOString();
let role = 'admin';

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ profile: { role } }) }));
vi.mock('@/lib/query/hooks/useDealsQuery', () => ({
  useDeals: () => ({
    isLoading: false,
    data: [
      { id: 'd1', title: 'Cota Clínica Alfa', boardId: 'b', status: 's1', value: 180000, probability: 20, isWon: false, isLost: false, ownerId: 'v1', createdAt: iso(-40), updatedAt: iso(-2), lastStageChangeDate: iso(-30) },
      { id: 'd2', title: 'Cota Centro Beta', boardId: 'b', status: 's2', value: 250000, probability: 50, isWon: false, isLost: false, ownerId: 'v2', createdAt: iso(-20), updatedAt: iso(-1), lastStageChangeDate: iso(-3) },
      { id: 'd3', title: 'Cota Unidade Gama', boardId: 'b', status: 's3', value: 320000, probability: 80, isWon: false, isLost: false, ownerId: 'v1', createdAt: iso(-15), updatedAt: iso(-1), lastStageChangeDate: iso(-2) },
      { id: 'd4', title: 'Cota fechada', boardId: 'b', status: 's3', value: 200000, isWon: true, isLost: false, closedAt: iso(-3), ownerId: 'v2', createdAt: iso(-60), updatedAt: iso(-3) },
      { id: 'd5', title: 'Cota anterior', boardId: 'b', status: 's3', value: 150000, isWon: true, isLost: false, closedAt: iso(-35), ownerId: 'v1', createdAt: iso(-90), updatedAt: iso(-35) },
      { id: 'd6', title: 'Cota perdida', boardId: 'b', status: 's2', value: 90000, isWon: false, isLost: true, lossReason: 'Preço', closedAt: iso(-10), ownerId: 'v1', createdAt: iso(-50), updatedAt: iso(-10) },
    ],
  }),
}));
vi.mock('@/lib/query/hooks/useActivitiesQuery', () => ({
  useActivities: () => ({
    data: [
      { id: 'a1', dealId: 'd1', dealTitle: 'Cota Clínica Alfa', type: 'CALL', title: 'Retornar ligação', date: iso(-1), completed: false, ownerId: 'v1' },
      { id: 'a2', dealId: 'd2', dealTitle: 'Cota Centro Beta', type: 'MEETING', title: 'Reunião de proposta', date: iso(1), completed: false, ownerId: 'v2' },
      { id: 'a3', dealId: 'd3', dealTitle: 'Cota Unidade Gama', type: 'TASK', title: 'Enviar minuta', date: iso(0), completed: true, ownerId: 'v1' },
    ],
  }),
}));
vi.mock('@/lib/query/hooks/useContactsQuery', () => ({
  useContacts: () => ({
    data: [
      { id: 'c1', name: 'Lead Fictício 1', createdAt: iso(-3) },
      { id: 'c2', name: 'Lead Fictício 2', createdAt: iso(-5), ownerId: 'v1', professionKind: 'medico', crmNumber: '000', crmUf: 'SP' },
    ],
  }),
}));
vi.mock('@/lib/query/hooks/useBoardsQuery', () => ({
  useBoards: () => ({
    data: [{ id: 'b', name: 'Venda de cotas', isDefault: true, stages: [{ id: 's1', label: 'Contato' }, { id: 's2', label: 'Proposta' }, { id: 's3', label: 'Negociação' }] }],
  }),
}));
vi.mock('@/lib/query/hooks', () => ({
  useOrgMembersQuery: () => ({ data: [{ id: 'v1', name: 'Vendedor Um', role: 'vendedor' }, { id: 'v2', name: 'Vendedora Dois', role: 'vendedor' }] }),
  usePendingLeadTransfersQuery: () => ({ data: [{ id: 't1' }] }),
}));

import { GestorCockpit } from './GestorCockpit';

describe('GestorCockpit', () => {
  beforeEach(() => {
    role = 'admin';
  });

  it('gestor vê indicadores, carteira por vendedor e leads', () => {
    render(<GestorCockpit />);
    expect(screen.getByText('Dashboard da equipe')).toBeInTheDocument();
    expect(screen.getByText('Em aberto')).toBeInTheDocument();
    expect(screen.getByText('Carteira por vendedor')).toBeInTheDocument();
    expect(screen.getByText('Leads e distribuição')).toBeInTheDocument();
    expect(screen.getByText('Retornar ligação')).toBeInTheDocument();
    if (process.env.COCKPIT_SNAPSHOT) writeFileSync(process.env.COCKPIT_SNAPSHOT, renderToStaticMarkup(<GestorCockpit />));
  });

  it('vendedor não vê carteira da equipe nem leads', () => {
    role = 'vendedor';
    render(<GestorCockpit />);
    expect(screen.queryByText('Carteira por vendedor')).not.toBeInTheDocument();
    expect(screen.queryByText('Leads e distribuição')).not.toBeInTheDocument();
    expect(screen.getByText('Em aberto')).toBeInTheDocument();
  });

  it('secretária não vê valores', () => {
    role = 'secretaria';
    render(<GestorCockpit />);
    expect(screen.queryByText('Em aberto')).not.toBeInTheDocument();
    expect(screen.queryByText('Funil')).not.toBeInTheDocument();
    expect(screen.getByText('Leads e distribuição')).toBeInTheDocument();
  });
});
