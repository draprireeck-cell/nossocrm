import { describe, expect, it } from 'vitest';
import { addMonths, splitInstallments } from './installments';

describe('parcelas', () => {
  it('divide sem perder centavos', () => {
    const p = splitInstallments(100_000, 3);
    expect(p).toEqual([33333.33, 33333.33, 33333.34]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(100_000, 2);
  });
  it('vencimentos mensais respeitam o fim do mês', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-10', 2)).toBe('2027-02-10');
  });
});
