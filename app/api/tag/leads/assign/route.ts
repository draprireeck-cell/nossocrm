import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';
import { assignLead } from '@/lib/tag/assignLead';

function json<T>(body: T, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const AssignSchema = z
  .object({
    contactId: z.string().uuid(),
    ownerId: z.string().uuid().nullable(),
    productId: z.string().uuid().nullable(),
  })
  .strict();

/**
 * POST /api/tag/leads/assign
 *
 * Gestor direciona um lead: define vendedor e produto. Se o lead ainda não tem
 * venda ativa, cria o negócio na primeira etapa da Régua Comercial; se já tem,
 * atualiza vendedor/produto (alteração auditada em deal_audit_log).
 *
 * Regras (uma venda por comprador, produto liberado, vendedor ativo) são
 * impostas no banco; esta rota só orquestra.
 */
export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const parsed = AssignSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Dados inválidos' }, 400);
  const { contactId, ownerId, productId } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { data: me } = await supabase
    .from('profiles')
    .select('id, role, organization_id')
    .eq('id', user.id)
    .maybeSingle();
  if (!me?.organization_id) return json({ error: 'Profile not found' }, 404);
  if (me.role !== 'admin') return json({ error: 'Somente o gestor pode direcionar leads' }, 403);
  const orgId = me.organization_id as string;

  const result = await assignLead(supabase, orgId, { contactId, ownerId, productId });
  if (!result.ok) return json({ error: result.error }, result.status);
  return json({ ok: true, dealId: result.dealId });
}
