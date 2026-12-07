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

const DecisionSchema = z
  .object({
    action: z.enum(['aprovar', 'recusar']),
    note: z.string().trim().max(500).optional(),
    // O gestor pode ajustar o vendedor/produto sugerido ao aprovar.
    ownerId: z.string().uuid().optional(),
    productId: z.string().uuid().nullable().optional(),
  })
  .strict();

/**
 * POST /api/tag/leads/requests/:id — decisão P2 = B.
 * A secretária sugere o direcionamento; somente o gestor aprova (o lead é
 * direcionado) ou recusa. Uma solicitação só pode ser decidida uma vez.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return json({ error: 'Solicitação inválida' }, 400);
  const parsed = DecisionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Dados inválidos' }, 400);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { data: me } = await supabase
    .from('profiles')
    .select('id, role, organization_id, active')
    .eq('id', user.id)
    .maybeSingle();
  if (!me?.organization_id || me.active === false) return json({ error: 'Profile not found' }, 404);
  if (me.role !== 'admin') return json({ error: 'Somente o gestor decide solicitações de direcionamento' }, 403);
  const orgId = me.organization_id as string;

  const { data: request } = await supabase
    .from('lead_assignment_requests')
    .select('id, contact_id, suggested_owner_id, suggested_product_id, status')
    .eq('id', id)
    .eq('organization_id', orgId)
    .maybeSingle();
  if (!request) return json({ error: 'Solicitação não encontrada' }, 404);
  if (request.status !== 'pendente') return json({ error: 'Esta solicitação já foi decidida' }, 409);

  const { action, note } = parsed.data;

  if (action === 'aprovar') {
    const ownerId = parsed.data.ownerId ?? (request.suggested_owner_id as string);
    const productId =
      parsed.data.productId !== undefined ? parsed.data.productId : (request.suggested_product_id as string | null);
    const result = await assignLead(supabase, orgId, {
      contactId: request.contact_id as string,
      ownerId,
      productId,
    });
    if (!result.ok) return json({ error: result.error }, result.status);
  }

  const { error } = await supabase
    .from('lead_assignment_requests')
    .update({ status: action === 'aprovar' ? 'aprovada' : 'recusada', decision_note: note ?? null })
    .eq('id', id)
    .eq('organization_id', orgId)
    .eq('status', 'pendente');
  if (error) {
    console.error('[tag/leads/requests] decision error:', error);
    return json({ error: 'Não foi possível registrar a decisão' }, 500);
  }

  return json({ ok: true });
}
