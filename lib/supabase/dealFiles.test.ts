import { describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({ supabase: null }));

import { validateDealFile, DEAL_FILE_MAX_BYTES } from './dealFiles';

describe('validateDealFile', () => {
  it('aceita PDF dentro do limite', () => {
    expect(validateDealFile({ size: 1024, type: 'application/pdf' })).toBeNull();
  });

  it('recusa arquivo acima de 10 MB', () => {
    expect(validateDealFile({ size: DEAL_FILE_MAX_BYTES + 1, type: 'application/pdf' })).toMatch(/10 MB/);
  });

  it('recusa tipo não permitido', () => {
    expect(validateDealFile({ size: 10, type: 'application/x-msdownload' })).toMatch(/não permitido/);
    expect(validateDealFile({ size: 10, type: '' })).toMatch(/não permitido/);
  });
});
