import { describe, expect, it } from 'vitest';
import { formatBRL, formatBRLCents } from './currency';

const norm = (s: string) => s.replace(/\s/g, ' ');

describe('currency', () => {
  it('formata em reais', () => {
    expect(norm(formatBRL(90000))).toBe('R$ 90.000');
    expect(norm(formatBRL(null))).toBe('R$ 0');
    expect(norm(formatBRLCents(1234.5))).toBe('R$ 1.234,50');
  });
});
