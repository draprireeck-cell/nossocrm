import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Mensagens de regra de negócio vindas dos triggers do banco (seguras para exibir). */
const BUSINESS_RULE_MESSAGES = [
  'Este comprador já possui uma venda ativa',
  'Este produto não está liberado para o vendedor escolhido',
  'Vendedor inativo não pode receber leads',
  'Leads só podem ser direcionados a vendedores ou ao gestor',
  'Vendedor não encontrado nesta organização',
  'Troca de vendedor permitida somente até a etapa Fechamento',
];

export function businessRuleMessage(message: string | undefined): string | null {
  if (!message) return null;
  return BUSINESS_RULE_MESSAGES.find((m) => message.includes(m)) ? message : null;
}

export type AssignLeadResult = { ok: true; dealId: string | null } | { ok: false; status: number; error: string };

/**
 * Direciona um lead (vendedor + produto). Se o lead ainda não tem venda ativa,
 * cria o negócio na primeira etapa da Régua Comercial; se já tem, atualiza
 * vendedor/produto (auditado). Regras (uma venda por comprador, produto
 * liberado, vendedor ativo, troca só até Fechamento) são impostas no banco.
 * Deve ser chamada com o client do usuário (RLS), já validado como gestor.
 */
export async function assignLead(
  supabase: SupabaseClient,
  orgId: string,
  { contactId, ownerId, productId }: { contactId: string; ownerId: string | null; productId: string | null }
): Promise<AssignLeadResult> {
  const json = (body: { error: string }, status: number): AssignLeadResult => ({ ok: false, status, error: body.error });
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
    .select('id, is_won, product_id, contract_signed_on')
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
    // Valor acompanha o produto enquanto o contrato definitivo não foi assinado.
    if (!activeDeal.is_won && !activeDeal.contract_signed_on && productId !== activeDeal.product_id && productPrice !== null) {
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

  return { ok: true, dealId };
}
