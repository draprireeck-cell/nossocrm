import { beforeEach, describe, expect, it, vi } from 'vitest'

// Builders simples do client service-role usado pelo agente de IA.
const builder = (data: unknown) => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(async () => ({ data, error: null })),
})

const profileQueryBuilder = builder({ first_name: 'Maria', nickname: null, role: 'vendedor' })
const dealsQueryBuilder = {
  ...builder({ title: 'Negócio X', contact_id: 'contact-1' }),
  update: vi.fn().mockReturnThis(),
}
const contactsQueryBuilder = builder({ owner_id: 'user-1' })
const transfersQueryBuilder = {
  insert: vi.fn(async () => ({ error: null as null | { code?: string; message: string } })),
}

const supabaseMock = {
  from: vi.fn((table: string) => {
    if (table === 'profiles') return profileQueryBuilder
    if (table === 'deals') return dealsQueryBuilder
    if (table === 'contacts') return contactsQueryBuilder
    if (table === 'lead_transfer_requests') return transfersQueryBuilder
    throw new Error(`Unexpected table: ${table}`)
  }),
}

vi.mock('@/lib/supabase/staticAdminClient', () => ({
  createStaticAdminClient: () => supabaseMock,
}))

import { createCRMTools } from '@/lib/ai/tools'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AI Tools · assignDeal (TAG Etapa 4)', () => {
  const tools = () =>
    createCRMTools({ organizationId: '11111111-1111-1111-1111-111111111111' }, 'user-1')

  it('cria solicitação de transferência em vez de trocar o responsável', async () => {
    const res = await tools().assignDeal.execute({ dealId: 'deal-1', newOwnerId: 'user-2' })

    expect(res).toMatchObject({ success: true })
    expect(String((res as { message?: string }).message)).toContain('Maria')
    expect(String((res as { message?: string }).message)).toContain('aprovação do gestor')
    expect(dealsQueryBuilder.update).not.toHaveBeenCalled()
    expect(transfersQueryBuilder.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_id: 'contact-1',
        from_owner_id: 'user-1',
        to_owner_id: 'user-2',
        requested_by: 'user-1',
      }),
    )
  })

  it('recusa destino secretária', async () => {
    profileQueryBuilder.maybeSingle.mockResolvedValueOnce({
      data: { first_name: 'Ana', nickname: null, role: 'secretaria' },
      error: null,
    })
    const res = await tools().assignDeal.execute({ dealId: 'deal-1', newOwnerId: 'user-3' })
    expect(res).toMatchObject({ success: false })
    expect(transfersQueryBuilder.insert).not.toHaveBeenCalled()
  })

  it('avisa quando já existe solicitação pendente', async () => {
    transfersQueryBuilder.insert.mockResolvedValueOnce({ error: { code: '23505', message: 'dup' } })
    const res = await tools().assignDeal.execute({ dealId: 'deal-1', newOwnerId: 'user-2' })
    expect(res).toMatchObject({ success: false, error: expect.stringContaining('pendente') })
  })
})
