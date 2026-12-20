/**
 * CRM Tag Saúde — régua comercial (8 etapas fixas) e requisitos de avanço.
 * As exigências são aplicadas no banco (trigger deals_tag_rules); aqui ficam
 * apenas os textos e a lógica de exibição.
 *
 * Reaproveita as colunas da régua de cotas:
 *  - intent_signed_on / intent_document_path     → documentos do cliente recebidos
 *  - contract_signed_on / contract_document_path → contrato assinado
 */
export const REGUA_STAGES = [
  'Oferta',
  'Explicação',
  'Documentos',
  'Contrato',
  'Pagamento',
  'Cadastro Tenex',
  'Onboarding',
  'NPS 7 dias',
] as const;
export type ReguaStageName = (typeof REGUA_STAGES)[number];

/** O que acontece em cada etapa (mostrado na venda). */
export const REGUA_HINTS: Record<ReguaStageName, string> = {
  Oferta: 'Mensagem oferecendo o Tag Saúde',
  Explicação: 'Contato com explicações sobre planos e benefícios',
  Documentos: 'Receber os documentos do cliente',
  Contrato: 'Assinatura do contrato',
  Pagamento: 'Confirmar o pagamento',
  'Cadastro Tenex': 'Cadastrar o beneficiário no Tenex',
  Onboarding: 'Enviar o onboarding ao cliente',
  'NPS 7 dias': 'Contato após 7 dias e nota de satisfação (NPS)',
};

export const STAGE = {
  OFERTA: 0,
  EXPLICACAO: 1,
  DOCUMENTOS: 2,
  CONTRATO: 3,
  PAGAMENTO: 4,
  TENEX: 5,
  ONBOARDING: 6,
  NPS: 7,
} as const;

/** Última etapa da régua. */
export const LAST_STAGE = STAGE.NPS;

/** Último estágio em que o gestor ainda pode trocar o vendedor. */
export const LAST_STAGE_FOR_OWNER_CHANGE = STAGE.CONTRATO;

export const STAGE_REQUIREMENTS: { stage: number; label: string }[] = [
  { stage: STAGE.CONTRATO, label: 'Documentos do cliente recebidos (data e arquivo)' },
  { stage: STAGE.PAGAMENTO, label: 'Contrato assinado (data e documento)' },
  { stage: STAGE.TENEX, label: 'Primeiro pagamento confirmado' },
  { stage: STAGE.ONBOARDING, label: 'Cadastro do beneficiário no Tenex registrado' },
  { stage: STAGE.NPS, label: 'Onboarding enviado' },
];

export interface DealGateState {
  intentSignedOn: string | null;
  intentDocumentPath: string | null;
  contractSignedOn: string | null;
  contractDocumentPath: string | null;
  saleValue: number;
  paidTotal: number;
  tenexRegisteredOn?: string | null;
  onboardingSentOn?: string | null;
}

/** Lista o que falta para a venda poder ficar na etapa `targetStage`. */
export function missingForStage(targetStage: number, s: DealGateState): string[] {
  const missing: string[] = [];
  if (targetStage >= STAGE.CONTRATO && (!s.intentSignedOn || !s.intentDocumentPath)) {
    missing.push(STAGE_REQUIREMENTS[0].label);
  }
  if (targetStage >= STAGE.PAGAMENTO && (!s.contractSignedOn || !s.contractDocumentPath)) {
    missing.push(STAGE_REQUIREMENTS[1].label);
  }
  if (targetStage >= STAGE.TENEX && !(s.paidTotal > 0)) {
    missing.push(STAGE_REQUIREMENTS[2].label);
  }
  if (targetStage >= STAGE.ONBOARDING && !s.tenexRegisteredOn) {
    missing.push(STAGE_REQUIREMENTS[3].label);
  }
  if (targetStage >= STAGE.NPS && !s.onboardingSentOn) {
    missing.push(STAGE_REQUIREMENTS[4].label);
  }
  return missing;
}

export function canChangeOwner(stageOrder: number | null | undefined, isWon: boolean): boolean {
  return !isWon && (stageOrder ?? 0) <= LAST_STAGE_FOR_OWNER_CHANGE;
}

// ---- Ficha do cliente ---------------------------------------------------------

export const CUSTOMER_TYPES = [
  { value: 'pf', label: 'Pessoa física' },
  { value: 'empresa', label: 'Empresa' },
] as const;

export const PAYMENT_METHODS = [
  { value: 'pix', label: 'PIX' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'cartao', label: 'Cartão de crédito' },
  { value: 'debito_automatico', label: 'Débito automático' },
] as const;

export function customerTypeLabel(v: string | null | undefined): string {
  return CUSTOMER_TYPES.find((t) => t.value === v)?.label ?? '—';
}

export function paymentMethodLabel(v: string | null | undefined): string {
  return PAYMENT_METHODS.find((t) => t.value === v)?.label ?? '—';
}

/** Classificação NPS: 9–10 promotor, 7–8 neutro, 0–6 detrator. */
export function npsCategory(score: number | null | undefined): 'promotor' | 'neutro' | 'detrator' | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  if (score >= 9) return 'promotor';
  if (score >= 7) return 'neutro';
  return 'detrator';
}
