import { describe, expect, it } from 'vitest';
import { computeCommission, projectedCommission } from './commission';
import { canChangeOwner, missingForStage, npsCategory, STAGE } from './regua';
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

describe('régua Tag Saúde (8 etapas)', () => {
  const base = {
    intentSignedOn: null,
    intentDocumentPath: null,
    contractSignedOn: null,
    contractDocumentPath: null,
    saleValue: 109,
    paidTotal: 0,
    tenexRegisteredOn: null,
    onboardingSentOn: null,
  };
  it('lista requisitos cumulativos por etapa', () => {
    expect(missingForStage(STAGE.DOCUMENTOS, base)).toEqual([]);
    expect(missingForStage(STAGE.CONTRATO, base)).toHaveLength(1);
    expect(missingForStage(STAGE.PAGAMENTO, base)).toHaveLength(2);
    expect(missingForStage(STAGE.NPS, base)).toHaveLength(5);
    expect(
      missingForStage(STAGE.NPS, {
        intentSignedOn: '2026-12-01',
        intentDocumentPath: 'a',
        contractSignedOn: '2026-12-02',
        contractDocumentPath: 'b',
        saleValue: 109,
        paidTotal: 109,
        tenexRegisteredOn: '2026-12-03',
        onboardingSentOn: '2026-12-03',
      })
    ).toEqual([]);
  });
  it('primeiro pagamento libera o cadastro no Tenex', () => {
    const signed = { ...base, intentSignedOn: '2026-12-01', intentDocumentPath: 'a', contractSignedOn: '2026-12-02', contractDocumentPath: 'b' };
    expect(missingForStage(STAGE.TENEX, signed)).toEqual(['Primeiro pagamento confirmado']);
    expect(missingForStage(STAGE.TENEX, { ...signed, paidTotal: 79 })).toEqual([]);
  });
  it('troca de vendedor só até Contrato', () => {
    expect(canChangeOwner(STAGE.CONTRATO, false)).toBe(true);
    expect(canChangeOwner(STAGE.PAGAMENTO, false)).toBe(false);
    expect(canChangeOwner(STAGE.DOCUMENTOS, true)).toBe(false);
  });
  it('classifica NPS', () => {
    expect(npsCategory(10)).toBe('promotor');
    expect(npsCategory(7)).toBe('neutro');
    expect(npsCategory(3)).toBe('detrator');
    expect(npsCategory(null)).toBeNull();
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

