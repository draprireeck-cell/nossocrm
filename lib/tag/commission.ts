/**
 * CRM TAG — comissão (decisão P5 = B).
 *
 * A comissão é devida a cada parcela recebida, sobre o valor efetivamente pago.
 *   percentual: valor pago × %
 *   valor fixo: valor fixo × (valor pago ÷ valor da venda)  — proporcional
 *
 * O cálculo oficial acontece no banco (trigger em deal_installments) e congela
 * a regra vigente; esta função espelha a fórmula para prévias na interface.
 */
export type CommissionType = 'percentual' | 'valor_fixo';
export type CommissionStatus = 'pendente' | 'paga';

export interface CommissionRule {
  type: CommissionType;
  value: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeCommission(rule: CommissionRule, paidAmount: number, saleValue: number): number {
  if (!(paidAmount > 0) || !(rule.value >= 0)) return 0;
  if (rule.type === 'percentual') return round2((paidAmount * rule.value) / 100);
  if (!(saleValue > 0)) return 0;
  return round2((rule.value * paidAmount) / saleValue);
}

/** Comissão total prevista para a venda inteira (soma das parcelas). */
export function projectedCommission(rule: CommissionRule, saleValue: number): number {
  return computeCommission(rule, saleValue, saleValue);
}

export function describeRule(rule: CommissionRule | null | undefined): string {
  if (!rule) return 'Sem regra';
  if (rule.type === 'percentual') {
    return `${rule.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% do valor pago`;
  }
  return `${rule.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} por venda (proporcional às parcelas)`;
}

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  pendente: 'Pendente',
  paga: 'Paga',
};
