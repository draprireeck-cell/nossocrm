import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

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

/** Mensagens de regra de negócio vindas dos triggers do banco (seguras para exibir). */
const BUSINESS_RULE_MESSAGES = [
  'Este comprador já possui uma venda ativa',
  'Este produto não está liberado para o vendedor escolhido',
  'Vendedor inativo não pode receber leads',
  'Leads só podem ser direcionados a vendedores ou ao gestor',
  'Vendedor não encontrado nesta organização',
];

function businessRuleMessage(message: string | undefined): string | null {
  if (!message) return null;
  return BUSINESS_RULE_MESSAGES.find((m) => message.includes(m)) ? message : null;
}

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

  const { data: contact } = await supabase
    .from('contacts')
    .select('id, name, organization_id')
    .eq('id', contactId)
    .eq('organization_id', orgId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!contact) return json({ error: 'Lead não encontrado' }, 404);

  let productPrice: number | null = null;
  if (productId) {
    const { data: product } = await supabase
      .from('products')
      .select('id, price')
      .eq('id', productId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (!product) return json({ error: 'Produto não encontrado' }, 404);
    productPrice = Number(product.price ?? 0);
  }

  const { data: activeDeal, error: dealLookupError } = await supabase
    .from('deals')
    .select('id, is_won, product_id')
    .eq('organization_id', orgId)
    .eq('contact_id', contactId)
    .is('deleted_at', null)
    .eq('is_lost', false)
    .maybeSingle();
  if (dealLookupError) {
    console.error('[tag/leads/assign] Deal lookup error:', dealLookupError);
    return json({ error: 'Erro ao consultar a venda do lead' }, 500);
  }

  const nowIso = new Date().toISOString();
  let dealId: string | null = activeDeal?.id ?? null;

  if (activeDeal) {
    if (!ownerId) {
      return json({ error: 'Este lead já está na régua. Escolha um vendedor (não é possível deixá-lo sem responsável).' }, 400);
    }
    const patch: Record<string, unknown> = { owner_id: ownerId, product_id: productId, updated_at: nowIso };
    // Valor acompanha o produto enquanto a venda não foi concluída.
    if (!activeDeal.is_won && productId !== activeDeal.product_id && productPrice !== null) {
      patch.value = productPrice;
    }
    const { error } = await supabase
      .from('deals')
      .update(patch)
      .eq('id', activeDeal.id)
      .eq('organization_id', orgId);
    if (error) {
      const msg = businessRuleMessage(error.message);
      if (msg) return json({ error: msg }, 409);
      console.error('[tag/leads/assign] Deal update error:', error);
      return json({ error: 'Não foi possível atualizar o direcionamento' }, 500);
    }
  } else if (ownerId) {
    const { data: board } = await supabase
      .from('boards')
      .select('id')
      .eq('organization_id', orgId)
      .eq('key', 'regua-tag')
      .is('deleted_at', null)
      .maybeSingle();
    if (!board) return json({ error: 'Régua Comercial não encontrada. Aplique a migração do CRM TAG.' }, 500);

    const { data: firstStage } = await supabase
      .from('board_stages')
      .select('id')
      .eq('board_id', board.id)
      .eq('organization_id', orgId)
      .order('order', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!firstStage) return json({ error: 'Régua Comercial sem etapas' }, 500);

    const { data: created, error } = await supabase
      .from('deals')
      .insert({
        title: contact.name,
        value: productPrice ?? 0,
        board_id: board.id,
        stage_id: firstStage.id,
        contact_id: contactId,
        owner_id: ownerId,
        product_id: productId,
        status: 'open',
        last_stage_change_date: nowIso,
        organization_id: orgId,
      })
      .select('id')
      .single();
    if (error) {
      const msg = businessRuleMessage(error.message);
      if (msg) return json({ error: msg }, 409);
      console.error('[tag/leads/assign] Deal insert error:', error);
      return json({ error: 'Não foi possível direcionar o lead' }, 500);
    }
    dealId = created.id;
  }

  const { error: contactError } = await supabase
    .from('contacts')
    .update({ owner_id: ownerId, updated_at: nowIso })
    .eq('id', contactId)
    .eq('organization_id', orgId);
  if (contactError) {
    console.error('[tag/leads/assign] Contact update error:', contactError);
    return json({ error: 'Venda atualizada, mas falhou ao registrar o responsável no lead' }, 500);
  }

  return json({ ok: true, dealId });
}
