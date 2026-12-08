import { describe, expect, it } from 'vitest';
import {
  detectDocumentType,
  formatDocument,
  formatPhone,
  isValidCnpj,
  isValidCpf,
  normalizePhone,
} from './seller';

// Números fictícios com dígitos verificadores válidos (exemplos de documentação).
describe('documentos', () => {
  it('valida CPF', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('123')).toBe(false);
  });

  it('valida CNPJ', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
  });

  it('detecta e formata', () => {
    expect(detectDocumentType('52998224725')).toBe('cpf');
    expect(detectDocumentType('11222333000181')).toBe('cnpj');
    expect(detectDocumentType('12345678900')).toBeNull();
    expect(formatDocument('52998224725')).toBe('529.982.247-25');
    expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81');
  });
});

describe('telefone', () => {
  it('normaliza e formata', () => {
    expect(normalizePhone('(47) 99999-0000')).toBe('47999990000');
    expect(normalizePhone('+55 47 3333-0000')).toBe('4733330000');
    expect(normalizePhone('999')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(formatPhone('47999990000')).toBe('(47) 99999-0000');
    expect(formatPhone('4733330000')).toBe('(47) 3333-0000');
  });
});
