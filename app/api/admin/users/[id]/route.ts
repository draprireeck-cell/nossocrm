import { z } from 'zod';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';
import { MAX_ACTIVE_SELLERS } from '@/lib/tag/roles';
import { normalizePhone } from '@/lib/tag/seller';

const UpdateUserSchema = z
  .object({
    role: z.enum(['admin', 'secretaria', 'vendedor']).optional(),
    active: z.boolean().optional(),
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().max(30).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nada para atualizar' });

/** ~100 anos: o Supabase não tem "ban permanente"; desfazemos com 'none'. */
const BAN_FOREVER = '876000h';

/**
 * PATCH /api/admin/users/[id] — gestor altera perfil (papel), status ativo,
 * nome e telefone.
 * O banco valida (trigger profiles_guard / enforce_seller_limit); aqui também
 * bloqueamos o login de usuários desativados no Supabase Auth.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const { id } = await ctx.params;
  const parsed = UpdateUserSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Dados inválidos' }, 400);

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
  if (me.role !== 'admin') return json({ error: 'Forbidden' }, 403);

  if (id === user.id && (parsed.data.role !== undefined || parsed.data.active !== undefined)) {
    return json({ error: 'Você não pode alterar o próprio perfil ou status' }, 400);
  }

  const { data: target } = await supabase
    .from('profiles')
    .select('id, organization_id, active')
    .eq('id', id)
    .maybeSingle();
  if (!target || target.organization_id !== me.organization_id) return json({ error: 'User not found' }, 404);

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.role !== undefined) patch.role = parsed.data.role;
  if (parsed.data.active !== undefined) patch.active = parsed.data.active;
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.phone !== undefined) {
    const phone = parsed.data.phone === null || parsed.data.phone.trim() === '' ? null : normalizePhone(parsed.data.phone);
    if (parsed.data.phone && !phone) return json({ error: 'Telefone inválido: informe DDD + número' }, 400);
    patch.phone = phone;
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', id)
    .eq('organization_id', me.organization_id);

  if (updateError) {
    if (updateError.message?.includes('Limite de')) {
      return json({ error: `Limite de ${MAX_ACTIVE_SELLERS} vendedores ativos atingido` }, 409);
    }
    console.error('[admin/users PATCH] Database error:', updateError);
    return json({ error: 'Não foi possível atualizar o usuário' }, 500);
  }

  if (parsed.data.active !== undefined && parsed.data.active !== target.active) {
    const admin = createStaticAdminClient();
    const { error: banError } = await admin.auth.admin.updateUserById(id, {
      ban_duration: parsed.data.active ? 'none' : BAN_FOREVER,
    });
    if (banError) {
      // O perfil inativo já não acessa dados (RLS); o ban só encerra o login.
      console.error('[admin/users PATCH] Auth ban error:', banError.message);
    }
  }

  return json({ ok: true });
}

function json<T>(body: T, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/**
 * Handler HTTP `DELETE` deste endpoint (Next.js Route Handler).
 *
 * @param {Request} req - Objeto da requisição.
 * @param {{ params: Promise<{ id: string; }>; }} ctx - Contexto de execução.
 * @returns {Promise<Response>} Retorna um valor do tipo `Promise<Response>`.
 */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const { id } = await ctx.params;

  const supabase = await createClient();
  const admin = createStaticAdminClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { data: me, error: meError } = await supabase
    .from('profiles')
    .select('id, role, organization_id')
    .eq('id', user.id)
    .single();

  if (meError || !me?.organization_id) return json({ error: 'Profile not found' }, 404);
  if (me.role !== 'admin') return json({ error: 'Forbidden' }, 403);

  if (id === user.id) return json({ error: 'Você não pode remover a si mesmo' }, 400);

  const { data: target, error: targetError } = await supabase
    .from('profiles')
    .select('id, email, organization_id')
    .eq('id', id)
    .maybeSingle();

  if (targetError) return json({ error: targetError.message }, 500);
  if (!target) return json({ error: 'User not found' }, 404);
  if (target.organization_id !== me.organization_id) return json({ error: 'Forbidden' }, 403);

  // Delete auth user first (cascades profile via FK, but we also try to remove profile explicitly)
  const { error: authDeleteError } = await admin.auth.admin.deleteUser(id);
  if (authDeleteError) return json({ error: authDeleteError.message }, 500);

  await supabase.from('profiles').delete().eq('id', id);

  return json({ ok: true });
}
