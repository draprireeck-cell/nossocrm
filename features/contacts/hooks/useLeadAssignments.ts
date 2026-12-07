import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { queryKeys } from '@/lib/query/queryKeys';

/** Venda ativa (não perdida/excluída) de um lead — no máximo uma por comprador. */
export interface LeadAssignment {
  dealId: string;
  contactId: string;
  ownerId: string | null;
  productId: string | null;
  stageName: string | null;
  stageOrder: number | null;
  isWon: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

export interface TeamProduct {
  id: string;
  name: string;
  price: number;
}

interface TeamData {
  sellers: TeamMember[];
  products: TeamProduct[];
  /** sellerId -> ids de produtos liberados */
  allowedBySeller: Record<string, string[]>;
}

/**
 * Carrega, para os leads visíveis, o vendedor/produto/etapa da venda ativa.
 * RLS garante o escopo: vendedor só recebe os próprios; gestor e secretária
 * veem todos (decisão P12).
 */
export function useLeadAssignments(contactIds: string[]) {
  const sortedIds = useMemo(() => [...contactIds].sort(), [contactIds]);

  return useQuery({
    queryKey: queryKeys.tagLeads.assignments(sortedIds),
    enabled: !!supabase && sortedIds.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<Record<string, LeadAssignment>> => {
      if (!supabase) return {};
      const { data, error } = await supabase
        .from('deals')
        .select('id, contact_id, owner_id, product_id, is_won, board_stages(name, order)')
        .in('contact_id', sortedIds)
        .is('deleted_at', null)
        .eq('is_lost', false);
      if (error) throw error;

      const map: Record<string, LeadAssignment> = {};
      for (const row of (data ?? []) as any[]) {
        if (!row.contact_id) continue;
        const stage = Array.isArray(row.board_stages) ? row.board_stages[0] : row.board_stages;
        map[row.contact_id] = {
          dealId: row.id,
          contactId: row.contact_id,
          ownerId: row.owner_id ?? null,
          productId: row.product_id ?? null,
          stageName: stage?.name ?? null,
          stageOrder: typeof stage?.order === 'number' ? stage.order : null,
          isWon: !!row.is_won,
        };
      }
      return map;
    },
  });
}

/** Equipe e produtos para os seletores do gestor. */
export function useLeadTeam() {
  const { organizationId, profile } = useAuth();
  const isGestor = profile?.role === 'admin';

  return useQuery({
    queryKey: queryKeys.tagLeads.team(organizationId ?? null),
    enabled: !!supabase && !!organizationId && !!profile,
    staleTime: 60_000,
    queryFn: async (): Promise<TeamData> => {
      if (!supabase || !organizationId) return { sellers: [], products: [], allowedBySeller: {} };

      const [profilesRes, productsRes, linksRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, name, email, role, active')
          .eq('organization_id', organizationId)
          .in('role', ['admin', 'vendedor']),
        supabase.from('products').select('id, name, price, active').eq('organization_id', organizationId),
        isGestor
          ? supabase.from('seller_products').select('seller_id, product_id').eq('organization_id', organizationId)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (profilesRes.error) throw profilesRes.error;

      const sellers: TeamMember[] = ((profilesRes.data ?? []) as any[])
        .map((p) => ({
          id: p.id,
          name: p.name || p.email || 'Sem nome',
          role: p.role,
          active: p.active !== false,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      const products: TeamProduct[] = ((productsRes.data ?? []) as any[])
        .filter((p) => p.active !== false)
        .map((p) => ({ id: p.id, name: p.name, price: Number(p.price ?? 0) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

      const allowedBySeller: Record<string, string[]> = {};
      for (const l of ((linksRes as any).data ?? []) as { seller_id: string; product_id: string }[]) {
        (allowedBySeller[l.seller_id] ||= []).push(l.product_id);
      }

      return { sellers, products, allowedBySeller };
    },
  });
}

/** Gestor direciona o lead (vendedor + produto). */
export function useAssignLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { contactId: string; ownerId: string | null; productId: string | null }) => {
      const res = await fetch('/api/tag/leads/assign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `Erro ao direcionar lead (HTTP ${res.status})`);
      return data as { ok: true; dealId: string | null };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tagLeads.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.deals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.contacts.all });
    },
  });
}
