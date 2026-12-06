/**
 * @fileoverview Org Members Query Hook
 *
 * Lista membros da organização para uso em dropdowns/filtros.
 * staleTime alto (5min) pois profiles mudam raramente.
 *
 * @module lib/query/hooks/useOrgMembersQuery
 */

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { queryKeys } from '../queryKeys';
import { supabase } from '@/lib/supabase';

export interface OrgMember {
  id: string;
  name: string;
  /** profiles.role ('admin' = gestor, 'secretaria', 'vendedor'/'user'). */
  role?: string | null;
}

export function useOrgMembersQuery() {
  const { profile } = useAuth();
  const orgId = profile?.organization_id;

  return useQuery({
    queryKey: queryKeys.orgMembers.list(orgId ?? ''),
    queryFn: async (): Promise<OrgMember[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name, role')
        .eq('organization_id', orgId!)
        .order('name');

      if (error) throw error;
      return (data ?? []).map((p) => ({
        id: p.id,
        name: p.name ?? 'Sem nome',
        role: p.role ?? null,
      }));
    },
    enabled: !!orgId,
    staleTime: 5 * 60 * 1000, // 5 minutos
    gcTime: 30 * 60 * 1000, // 30 minutos
  });
}
