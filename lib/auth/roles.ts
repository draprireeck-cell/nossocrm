/**
 * Papéis do CRM (TAG Etapa 3).
 *
 * Espelha a função SQL `public.app_role()`:
 * - 'admin' (valor legado) e 'gestor' → gestor
 * - 'secretaria' → secretaria
 * - qualquer outro valor ('vendedor', 'user', vazio) → vendedor
 *
 * A autorização de verdade está no banco (RLS). Use estes helpers só para
 * decidir o que mostrar na interface e para checagens em rotas de servidor.
 */
export type AppRole = 'gestor' | 'secretaria' | 'vendedor';

/** Valores aceitos em profiles.role e em convites. */
export type StoredRole = 'admin' | 'secretaria' | 'vendedor';

export function appRole(role: string | null | undefined): AppRole {
  switch (role) {
    case 'admin':
    case 'gestor':
      return 'gestor';
    case 'secretaria':
      return 'secretaria';
    default:
      return 'vendedor';
  }
}

export function isGestor(role: string | null | undefined): boolean {
  return appRole(role) === 'gestor';
}

export const ROLE_LABEL: Record<AppRole, string> = {
  gestor: 'Gestor',
  secretaria: 'Secretária',
  vendedor: 'Vendedor',
};

export function roleLabel(role: string | null | undefined): string {
  return ROLE_LABEL[appRole(role)];
}
