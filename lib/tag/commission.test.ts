import { describe, expect, it } from 'vitest';
import { computeCommission, projectedCommission } from './commission';
import { canChangeOwner, missingForStage, STAGE } from './regua';
import { formatDateBR, parseMoneyBR, todaySP } from './format';

describe('computeCommission (P5 = B)', () => {
  it('percentual incide sobre o valor pago da parcela', () => {
    expect(computeCommission({ type: 'percentual', value: 5 }, 50_000, 100_000)).toBe(2500);
  });
  it('valor fixo é proporcional à parcela', () => {
    expect(computeCommission({ type: 'valor_fixo', value: 3000 }, 25_000, 100_000)).toBe(750);
    expect(projectedCommission({ type: 'valor_fixo', value: 3000 }, 100_000)).toBe(3000);
  });
  it('sem valor pago ou sem valor de venda não gera comissão', () => {
    expect(computeCommission({ type: 'percentual', value: 5 }, 0, 100_000)).toBe(0);
    expect(computeCommission({ type: 'valor_fixo', value: 3000 }, 10_000, 0)).toBe(0);
  });
});

describe('régua (P1 e P4)', () => {
  const base = {
    intentSignedOn: null,
    intentDocumentPath: null,
    contractSignedOn: null,
    contractDocumentPath: null,
    saleValue: 100_000,
    paidTotal: 0,
  };
  it('lista requisitos cumulativos por etapa', () => {
    expect(missingForStage(STAGE.PROPOSTA, base)).toEqual([]);
    expect(missingForStage(STAGE.FECHAMENTO, base)).toHaveLength(1);
    expect(missingForStage(STAGE.COMISSAO, base)).toHaveLength(3);
    expect(
      missingForStage(STAGE.COMISSAO, {
        intentSignedOn: '2026-12-01',
        intentDocumentPath: 'a',
        contractSignedOn: '2026-12-02',
        contractDocumentPath: 'b',
        saleValue: 100_000,
        paidTotal: 100_000,
      })
    ).toEqual([]);
  });
  it('troca de vendedor só até Fechamento', () => {
    expect(canChangeOwner(STAGE.FECHAMENTO, false)).toBe(true);
    expect(canChangeOwner(STAGE.PAGAMENTO, false)).toBe(false);
    expect(canChangeOwner(STAGE.PROPOSTA, true)).toBe(false);
  });
});

describe('formatação pt-BR', () => {
  it('datas puras e dinheiro digitado', () => {
    expect(formatDateBR('2026-12-07')).toBe('07/12/2026');
    expect(parseMoneyBR('R$ 1.234,56')).toBe(1234.56);
    expect(parseMoneyBR('1500')).toBe(1500);
    expect(parseMoneyBR('')).toBeNull();
  });
  it('dia em São Paulo', () => {
    expect(todaySP(new Date('2026-12-08T02:00:00Z'))).toBe('2026-12-07');
  });
});
