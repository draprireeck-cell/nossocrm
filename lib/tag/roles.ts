/**
 * CRM TAG — perfis de acesso.
 *
 * O papel "gestor" é armazenado como `admin` (compatível com o restante do CRM).
 * As regras de acesso são aplicadas no banco (RLS + triggers, migração
 * 20261207000000_tag_crm_fase1.sql); estas constantes servem só à interface.
 */
/** Tag Saúde: admin = Consultor (gestor), secretaria = Operacional, vendedor = Vendedor. */
export type TagRole = 'admin' | 'secretaria' | 'vendedor';

export const TAG_ROLES: readonly TagRole[] = ['admin', 'secretaria', 'vendedor'] as const;

export const MAX_ACTIVE_SELLERS = 10;

export const ROLE_LABELS: Record<TagRole, string> = {
  admin: 'Consultor',
  secretaria: 'Operacional',
  vendedor: 'Vendedor',
};

export function roleLabel(role: string | null | undefined): string {
  if (role && role in ROLE_LABELS) return ROLE_LABELS[role as TagRole];
  return 'Vendedor';
}

export function isGestor(role: string | null | undefined): boolean {
  return role === 'admin';
}

/** Pode cadastrar/importar leads (consultor e operacional). */
export function canRegisterLeads(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'secretaria';
}

/** Financeiro (faturamento, recebimentos, comissões): somente o consultor. */
export function canSeeFinance(role: string | null | undefined): boolean {
  return role === 'admin';
}

/** Registra pagamentos e etapas administrativas (consultor e operacional). */
export function canOperate(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'secretaria';
}

/**
 * Vendedor não lança no CRM: usa só o próprio painel e a lista de leads do dia.
 * Rotas liberadas para ele (o resto redireciona para /painel).
 */
export const VENDEDOR_ROUTES = ['/painel', '/meus-leads', '/profile'] as const;

export function vendedorCanOpen(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return VENDEDOR_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}
