import { describe, expect, it } from 'vitest';
import { shiftPeriod } from './period';

describe('shiftPeriod', () => {
  it('advances within the same year', () => {
    expect(shiftPeriod('2026-03', 1)).toBe('2026-04');
  });

  it('wraps forward across a year boundary', () => {
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
  });

  it('wraps backward across a year boundary', () => {
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
  });

  it('handles multi-month deltas spanning more than one year boundary', () => {
    expect(shiftPeriod('2026-11', 14)).toBe('2028-01');
  });
});
