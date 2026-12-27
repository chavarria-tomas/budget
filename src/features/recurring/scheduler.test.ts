import { describe, expect, it } from 'vitest';
import { computeNextDueDate, catchUpOccurrences, previewUpcoming } from './scheduler';
import type { RecurringRule } from './types';

describe('computeNextDueDate', () => {
  it('advances by days', () => {
    expect(computeNextDueDate('2026-01-05', { unit: 'day', interval: 10 })).toBe('2026-01-15');
  });

  it('advances by weeks', () => {
    expect(computeNextDueDate('2026-01-05', { unit: 'week', interval: 2 })).toBe('2026-01-19');
  });

  it('advances by months, preserving day-of-month in a normal case', () => {
    expect(computeNextDueDate('2026-03-15', { unit: 'month', interval: 1 })).toBe('2026-04-15');
  });

  it('clamps day-of-month when the target month is shorter (Jan 31 -> Feb 28, non-leap year)', () => {
    expect(computeNextDueDate('2026-01-31', { unit: 'month', interval: 1 })).toBe('2026-02-28');
  });

  it('clamps to Feb 29 on a leap year', () => {
    expect(computeNextDueDate('2028-01-31', { unit: 'month', interval: 1 })).toBe('2028-02-29');
  });

  it('advances across a year boundary', () => {
    expect(computeNextDueDate('2026-12-15', { unit: 'month', interval: 1 })).toBe('2027-01-15');
  });

  it('advances by years', () => {
    expect(computeNextDueDate('2026-06-01', { unit: 'year', interval: 1 })).toBe('2027-06-01');
  });

  it('clamps a Feb 29 leap-year date advancing by a year to a non-leap year', () => {
    expect(computeNextDueDate('2028-02-29', { unit: 'year', interval: 1 })).toBe('2029-02-28');
  });

  it('handles multi-month intervals that span more than one year', () => {
    expect(computeNextDueDate('2026-06-15', { unit: 'month', interval: 18 })).toBe('2027-12-15');
  });
});

describe('catchUpOccurrences', () => {
  const monthly: Pick<RecurringRule, 'nextDueDate' | 'frequency'> = {
    nextDueDate: '2026-01-15',
    frequency: { unit: 'month', interval: 1 },
  };

  it('returns nothing due when the next due date is still in the future', () => {
    const result = catchUpOccurrences(monthly, '2026-01-01');
    expect(result.dueDates).toEqual([]);
    expect(result.nextDueDate).toBe('2026-01-15');
  });

  it('returns exactly one due date when caught up on time', () => {
    const result = catchUpOccurrences(monthly, '2026-01-15');
    expect(result.dueDates).toEqual(['2026-01-15']);
    expect(result.nextDueDate).toBe('2026-02-15');
  });

  it('catches up multiple missed occurrences if the app was not opened for a while', () => {
    const result = catchUpOccurrences(monthly, '2026-04-20');
    expect(result.dueDates).toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15']);
    expect(result.nextDueDate).toBe('2026-05-15');
  });
});

describe('previewUpcoming', () => {
  it('lists future occurrences without mutating the rule', () => {
    const rule: Pick<RecurringRule, 'nextDueDate' | 'frequency'> = {
      nextDueDate: '2026-01-31',
      frequency: { unit: 'month', interval: 1 },
    };
    expect(previewUpcoming(rule, 3)).toEqual(['2026-01-31', '2026-02-28', '2026-03-28']);
  });
});
