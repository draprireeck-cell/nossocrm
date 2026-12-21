import { describe, expect, it } from 'vitest';
import { formatPhoneBR, leadsPdfFileName } from './leadsPdf';

describe('leadsPdf', () => {
  it('formata celular e fixo brasileiros', () => {
    expect(formatPhoneBR('+5547991234567')).toBe('(47) 99123-4567');
    expect(formatPhoneBR('+554733541234')).toBe('(47) 3354-1234');
    expect(formatPhoneBR(null)).toBe('');
  });
  it('gera nome de arquivo sem acentos', () => {
    expect(leadsPdfFileName('Salete', 'Dia 22/12/2026')).toBe('leads-salete-dia-22-12-2026.pdf');
    expect(leadsPdfFileName('Fran Operação', 'Todos os dias')).toBe('leads-fran-operacao-todos-os-dias.pdf');
  });
});
