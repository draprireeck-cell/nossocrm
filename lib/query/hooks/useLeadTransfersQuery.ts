/**
 * Hooks de transferência de leads (TAG Etapa 4).
 * Depois de qualquer decisão, invalida leads, vendas e agenda: a transferência
 * move o lead, as vendas em aberto e os compromissos pendentes.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { isGestor } from '@/lib/auth/roles';
import { leadTransfersService } from '@/lib/supabase/leadTransfers';
import { queryKeys } from '../queryKeys';

export function usePendingLeadTransfersQuery() {
  const { profile } = useAuth();
  const orgId = profile?.organization_id ?? '';
  const role = profile?.role;
  return useQuery({
    queryKey: queryKeys.leadTransfers.pending(orgId),
    queryFn: () => leadTransfersService.listPending(),
    // Gestor decide; secretária acompanha as que pediu (RLS filtra).
    enabled: !!orgId && (isGestor(role) || role === 'secretaria'),
    staleTime: 30 * 1000,
  });
}

function useInvalidateAfterTransfer() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: queryKeys.leadTransfers.all });
    qc.invalidateQueries({ queryKey: queryKeys.contacts.all });
    qc.invalidateQueries({ queryKey: queryKeys.deals.all });
    qc.invalidateQueries({ queryKey: queryKeys.activities.all });
  };
}

export function useRequestLeadTransfer() {
  const done = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (v: { contactId: string; toOwnerId: string; reason: string }) =>
      leadTransfersService.request(v.contactId, v.toOwnerId, v.reason),
    onSuccess: done,
  });
}

export function useApproveLeadTransfer() {
  const done = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (v: { requestId: string; toOwnerId?: string }) =>
      leadTransfersService.approve(v.requestId, v.toOwnerId),
    onSuccess: done,
  });
}

export function useRejectLeadTransfer() {
  const done = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (v: { requestId: string; reason: string }) =>
      leadTransfersService.reject(v.requestId, v.reason),
    onSuccess: done,
  });
}

export function useCancelLeadTransfer() {
  const done = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (requestId: string) => leadTransfersService.cancel(requestId),
    onSuccess: done,
  });
}

export function useAssignLead() {
  const done = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (v: { contactId: string; toOwnerId: string; reason?: string }) =>
      leadTransfersService.assign(v.contactId, v.toOwnerId, v.reason),
    onSuccess: done,
  });
}

export function useValidateLeadCrm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { contactId: string; valid?: boolean }) =>
      leadTransfersService.validateCrm(v.contactId, v.valid ?? true),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contacts.all }),
  });
}
