/** Formatação de valores em reais (pt-BR), usada em todo o CRM. */
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const BRL_CENTS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

/** R$ 90.000 (sem centavos). */
export const formatBRL = (value: number | null | undefined) => BRL.format(Number(value) || 0);

/** R$ 1.234,56 (com centavos, para preços de itens). */
export const formatBRLCents = (value: number | null | undefined) => BRL_CENTS.format(Number(value) || 0);
