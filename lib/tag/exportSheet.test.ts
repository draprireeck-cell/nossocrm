import { describe, expect, it } from 'vitest';
import { buildCsv } from './exportSheet';

describe('buildCsv', () => {
  it('usa ; com BOM, escapa aspas e neutraliza fórmulas', () => {
    const csv = buildCsv(['Lead', 'Valor'], [['Dr. "Teste"; Um', 1234.5], ['=HYPERLINK("x")', null]]);
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Lead;Valor');
    expect(lines[1]).toBe('"Dr. ""Teste""; Um";1.234,5');
    expect(lines[2]).toBe(`"'=HYPERLINK(""x"")";`);
  });
});
