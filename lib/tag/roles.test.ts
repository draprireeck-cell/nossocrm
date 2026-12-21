import { describe, expect, it } from 'vitest';
import { vendedorCanOpen } from './roles';

describe('vendedor só no painel', () => {
  it('libera painel, meus leads e perfil', () => {
    expect(vendedorCanOpen('/painel')).toBe(true);
    expect(vendedorCanOpen('/meus-leads')).toBe(true);
    expect(vendedorCanOpen('/profile')).toBe(true);
  });
  it('bloqueia leads, régua, vendas e financeiro', () => {
    for (const p of ['/contacts', '/boards', '/deals/abc', '/financeiro', '/activities', '/painelx', null]) {
      expect(vendedorCanOpen(p)).toBe(false);
    }
  });
});
