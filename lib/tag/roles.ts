/**
 * CRM TAG — perfis de acesso.
 *
 * O papel "gestor" é armazenado como `admin` (compatível com o restante do CRM).
 * As regras de acesso são aplicadas no banco (RLS + triggers, migração
 * 20261207000000_tag_crm_fase1.sql); estas constantes servem só à interface.
 */
export type TagRole = 'admin' | 'secretaria' | 'vendedor';

export const TAG_ROLES: readonly TagRole[] = ['admin', 'secretaria', 'vendedor'] as const;

export const MAX_ACTIVE_SELLERS = 10;

export const ROLE_LABELS: Record<TagRole, string> = {
  admin: 'Gestor',
  secretaria: 'Secretária',
  vendedor: 'Vendedor',
};

export function roleLabel(role: string | null | undefined): string {
  if (role && role in ROLE_LABELS) return ROLE_LABELS[role as TagRole];
  return 'Vendedor';
}

export function isGestor(role: string | null | undefined): boolean {
  return role === 'admin';
}

/** Pode cadastrar/importar leads (gestor e secretária). */
export function canRegisterLeads(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'secretaria';
}
