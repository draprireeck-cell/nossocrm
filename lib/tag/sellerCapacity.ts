import { MAX_ACTIVE_SELLERS } from './roles';

type CountQuery = {
  from: (table: string) => any;
};

/**
 * Vagas de vendedor disponíveis: limite − (vendedores ativos + convites de
 * vendedor pendentes). O banco também impõe o limite na criação do perfil;
 * esta checagem evita emitir convites que não poderão ser aceitos.
 */
export async function getSellerCapacity(
  supabase: CountQuery,
  organizationId: string
): Promise<{ active: number; pendingInvites: number; available: number }> {
  const nowIso = new Date().toISOString();

  const [{ count: active, error: activeError }, { count: pending, error: pendingError }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('role', 'vendedor')
      .eq('active', true),
    supabase
      .from('organization_invites')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('role', 'vendedor')
      .is('used_at', null)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`),
  ]);

  if (activeError) throw activeError;
  if (pendingError) throw pendingError;

  const activeCount = active ?? 0;
  const pendingCount = pending ?? 0;
  return {
    active: activeCount,
    pendingInvites: pendingCount,
    available: Math.max(0, MAX_ACTIVE_SELLERS - activeCount - pendingCount),
  };
}
