import { describe, expect, it } from 'vitest';
import { normalizeCrmNumber, professionLabel, validateLeadForm, type LeadFormFields } from './leadFields';

const base: LeadFormFields = {
  name: 'Lead Fictício',
  phone: '+5511900000000',
  professionKind: 'outro',
  profession: 'Dentista',
  crmNumber: '',
  crmUf: '',
};

describe('validateLeadForm', () => {
  it('aceita outra profissão completa', () => {
    expect(validateLeadForm(base)).toBeNull();
  });
  it('exige nome, telefone e profissão', () => {
    expect(validateLeadForm({ ...base, name: ' ' })).toMatch(/nome/);
    expect(validateLeadForm({ ...base, phone: '' })).toMatch(/telefone/);
    expect(validateLeadForm({ ...base, professionKind: '' })).toMatch(/profissão/);
    expect(validateLeadForm({ ...base, profession: '' })).toMatch(/qual é a profissão/);
  });
  it('médico exige CRM e UF válidos', () => {
    const med = { ...base, professionKind: 'medico' as const, profession: '' };
    expect(validateLeadForm(med)).toMatch(/CRM/);
    expect(validateLeadForm({ ...med, crmNumber: '12.345' })).toMatch(/UF/);
    expect(validateLeadForm({ ...med, crmNumber: '12.345', crmUf: 'XX' })).toMatch(/UF/);
    expect(validateLeadForm({ ...med, crmNumber: '12.345', crmUf: 'sp' })).toBeNull();
  });
});

describe('helpers', () => {
  it('normaliza CRM para dígitos', () => {
    expect(normalizeCrmNumber('CRM 12.345-6')).toBe('123456');
  });
  it('descreve a profissão', () => {
    expect(professionLabel({ professionKind: 'medico', profession: 'Dermatologia' })).toBe('Médico · Dermatologia');
    expect(professionLabel({ professionKind: 'outro', profession: 'Dentista' })).toBe('Dentista');
    expect(professionLabel({})).toBe('');
  });
});
