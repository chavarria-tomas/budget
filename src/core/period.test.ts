import { describe, expect, it, vi, afterEach } from 'vitest';
import { shiftPeriod, todayISO, currentPeriod } from './period';

describe('todayISO / currentPeriod', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('uses the local calendar date, not UTC — late evening Dec 31 in a negative-offset zone is still December locally', () => {
    // 10pm Dec 31 Pacific (UTC-8) is already 06:00 Jan 1 in UTC — exactly the gap that
    // used to make an envelope added "tonight" silently post to next year's period.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T06:00:00Z'));
    vi.stubEnv('TZ', 'America/Los_Angeles');

    expect(todayISO()).toBe('2026-12-31');
    expect(currentPeriod()).toBe('2026-12');
  });
});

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
