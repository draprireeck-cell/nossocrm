import type { ProfessionKind } from '@/types';

/**
 * Cadastro mínimo do lead (TAG Etapa 4): nome, telefone e profissão.
 * Médico exige CRM e UF. O banco repete esta validação
 * (trigger validate_lead_fields); aqui ela só antecipa a mensagem.
 */
export const BR_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export interface LeadFormFields {
  name: string;
  phone: string;
  professionKind: ProfessionKind | '';
  profession: string;
  crmNumber: string;
  crmUf: string;
}

export function normalizeCrmNumber(value: string): string {
  return (value || '').replace(/\D/g, '');
}

export function validateLeadForm(f: LeadFormFields): string | null {
  if (!f.name.trim()) return 'Informe o nome do lead.';
  if (!f.phone.trim()) return 'Informe o telefone do lead.';
  if (!f.professionKind) return 'Informe a profissão do lead.';
  if (f.professionKind === 'outro' && !f.profession.trim()) return 'Informe qual é a profissão.';
  if (f.professionKind === 'medico') {
    const crm = normalizeCrmNumber(f.crmNumber);
    if (!crm) return 'Para médico, informe o CRM.';
    if (crm.length > 10) return 'CRM inválido.';
    if (!(BR_UFS as readonly string[]).includes(f.crmUf.toUpperCase())) return 'Para médico, informe a UF do CRM.';
  }
  return null;
}

export function professionLabel(c: { professionKind?: ProfessionKind; profession?: string }): string {
  if (c.professionKind === 'medico') return c.profession ? `Médico · ${c.profession}` : 'Médico';
  if (c.professionKind === 'outro') return c.profession || 'Outra profissão';
  return '';
}
