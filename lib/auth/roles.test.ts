import { describe, expect, it } from 'vitest';
import { appRole, isGestor, roleLabel } from './roles';

describe('papéis do CRM', () => {
  it('trata admin legado e gestor como gestor', () => {
    expect(appRole('admin')).toBe('gestor');
    expect(appRole('gestor')).toBe('gestor');
    expect(isGestor('admin')).toBe(true);
  });

  it('reconhece secretaria', () => {
    expect(appRole('secretaria')).toBe('secretaria');
    expect(isGestor('secretaria')).toBe(false);
    expect(roleLabel('secretaria')).toBe('Secretária');
  });

  it('qualquer outro valor é vendedor (menor privilégio)', () => {
    expect(appRole('vendedor')).toBe('vendedor');
    expect(appRole('user')).toBe('vendedor');
    expect(appRole(null)).toBe('vendedor');
    expect(appRole('ADMIN')).toBe('vendedor');
    expect(isGestor(undefined)).toBe(false);
  });
});
