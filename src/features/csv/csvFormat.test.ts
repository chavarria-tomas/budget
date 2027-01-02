import { describe, expect, it } from 'vitest';
import {
  serializeRow,
  serializeCsv,
  parseCsv,
  escapeSpreadsheetFormula,
  unescapeSpreadsheetFormula,
} from './csvFormat';

describe('serializeRow', () => {
  it('leaves plain fields unquoted', () => {
    expect(serializeRow(['2026-01-01', 'Whole Foods', '-60'])).toBe('2026-01-01,Whole Foods,-60');
  });

  it('quotes a field containing a comma', () => {
    expect(serializeRow(['lunch, with Sam'])).toBe('"lunch, with Sam"');
  });

  it('quotes and escapes a field containing a double quote', () => {
    expect(serializeRow(['she said "hi"'])).toBe('"she said ""hi"""');
  });

  it('quotes a field containing a newline', () => {
    expect(serializeRow(['line one\nline two'])).toBe('"line one\nline two"');
  });
});

describe('escapeSpreadsheetFormula', () => {
  it.each(['=cmd|calc', '+1+1', '-2+2', '@SUM(A1)', '\ttabbed'])(
    'prefixes a leading-risky field %s with an apostrophe',
    (field) => {
      expect(escapeSpreadsheetFormula(field)).toBe(`'${field}`);
    },
  );

  it('leaves an ordinary field untouched', () => {
    expect(escapeSpreadsheetFormula('Whole Foods')).toBe('Whole Foods');
  });

  it('leaves an empty field untouched', () => {
    expect(escapeSpreadsheetFormula('')).toBe('');
  });
});

describe('unescapeSpreadsheetFormula', () => {
  it('strips the apostrophe escapeSpreadsheetFormula added', () => {
    expect(unescapeSpreadsheetFormula("'=cmd|calc")).toBe('=cmd|calc');
  });

  it('leaves a field with no risky character after the apostrophe untouched', () => {
    expect(unescapeSpreadsheetFormula("'tis the season")).toBe("'tis the season");
  });

  it('leaves an ordinary field untouched', () => {
    expect(unescapeSpreadsheetFormula('Whole Foods')).toBe('Whole Foods');
  });

  it('round-trips every risky-leading-character case', () => {
    for (const field of ['=cmd|calc', '+1+1', '-2+2', '@SUM(A1)', '\ttabbed']) {
      expect(unescapeSpreadsheetFormula(escapeSpreadsheetFormula(field))).toBe(field);
    }
  });
});

describe('parseCsv', () => {
  it('parses plain comma-separated rows', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('parses a quoted field containing a comma', () => {
    expect(parseCsv('date,notes\n2026-01-01,"lunch, with Sam"')).toEqual([
      ['date', 'notes'],
      ['2026-01-01', 'lunch, with Sam'],
    ]);
  });

  it('parses an escaped double quote inside a quoted field', () => {
    expect(parseCsv('note\n"she said ""hi"""')).toEqual([['note'], ['she said "hi"']]);
  });

  it('parses a quoted field containing an embedded newline', () => {
    expect(parseCsv('note\n"line one\nline two"')).toEqual([['note'], ['line one\nline two']]);
  });

  it('handles CRLF line endings', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('round-trips serialize -> parse for tricky content', () => {
    const original = [
      ['date', 'payee', 'notes'],
      ['2026-01-01', 'Whole Foods, Inc.', 'said "thanks"\nsecond line'],
    ];
    expect(parseCsv(serializeCsv(original))).toEqual(original);
  });

  it('ignores trailing blank lines', () => {
    expect(parseCsv('a,b\n1,2\n\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});
