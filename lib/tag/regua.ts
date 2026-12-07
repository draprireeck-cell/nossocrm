/**
 * CRM TAG — régua comercial (6 etapas fixas) e requisitos de avanço (P4).
 * As exigências são aplicadas no banco (trigger deals_tag_rules); aqui ficam
 * apenas os textos e a lógica de exibição.
 */
export const REGUA_STAGES = ['Contato', 'Reunião', 'Proposta', 'Fechamento', 'Pagamento', 'Comissão'] as const;
export type ReguaStageName = (typeof REGUA_STAGES)[number];

export const STAGE = {
  CONTATO: 0,
  REUNIAO: 1,
  PROPOSTA: 2,
  FECHAMENTO: 3,
  PAGAMENTO: 4,
  COMISSAO: 5,
} as const;

/** Último estágio em que o gestor ainda pode trocar o vendedor (P1 = A). */
export const LAST_STAGE_FOR_OWNER_CHANGE = STAGE.FECHAMENTO;

export const STAGE_REQUIREMENTS: { stage: number; label: string }[] = [
  { stage: STAGE.FECHAMENTO, label: 'Contrato de intenção assinado (data e documento)' },
  { stage: STAGE.PAGAMENTO, label: 'Contrato definitivo assinado (data e documento)' },
  { stage: STAGE.COMISSAO, label: 'Pagamento 100% quitado' },
];

export interface DealGateState {
  intentSignedOn: string | null;
  intentDocumentPath: string | null;
  contractSignedOn: string | null;
  contractDocumentPath: string | null;
  saleValue: number;
  paidTotal: number;
}

/** Lista o que falta para a venda poder ficar na etapa `targetStage`. */
export function missingForStage(targetStage: number, s: DealGateState): string[] {
  const missing: string[] = [];
  if (targetStage >= STAGE.FECHAMENTO && (!s.intentSignedOn || !s.intentDocumentPath)) {
    missing.push(STAGE_REQUIREMENTS[0].label);
  }
  if (targetStage >= STAGE.PAGAMENTO && (!s.contractSignedOn || !s.contractDocumentPath)) {
    missing.push(STAGE_REQUIREMENTS[1].label);
  }
  if (targetStage >= STAGE.COMISSAO && !(s.saleValue > 0 && s.paidTotal >= s.saleValue)) {
    missing.push(STAGE_REQUIREMENTS[2].label);
  }
  return missing;
}

export function canChangeOwner(stageOrder: number | null | undefined, isWon: boolean): boolean {
  return !isWon && (stageOrder ?? 0) <= LAST_STAGE_FOR_OWNER_CHANGE;
}
