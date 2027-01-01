import { describe, expect, it } from 'vitest';
import { computeBudgetAllocation } from './budgetAllocation';
import type { Envelope } from '../envelopes/types';

function envelope(seriesId: string, name: string, period: string, budgeted: number): Envelope {
  return { id: `${seriesId}-${period}`, seriesId, name, categoryId: 'cat-1', period, budgeted };
}

describe('computeBudgetAllocation', () => {
  it('sums budgeted per envelope series and sorts descending', () => {
    const envelopes = [
      envelope('series-rent', 'Rent', '2026-01', 1500),
      envelope('series-groceries', 'Groceries', '2026-01', 500),
    ];

    expect(computeBudgetAllocation(envelopes)).toEqual([
      { name: 'Rent', value: 1500 },
      { name: 'Groceries', value: 500 },
    ]);
  });

  it('sums across multiple periods of the same series', () => {
    const envelopes = [
      envelope('series-groceries', 'Groceries', '2026-01', 500),
      envelope('series-groceries', 'Groceries', '2026-02', 600),
    ];

    expect(computeBudgetAllocation(envelopes)).toEqual([{ name: 'Groceries', value: 1100 }]);
  });

  it('excludes a zero-budgeted envelope', () => {
    const envelopes = [envelope('series-empty', 'Empty', '2026-01', 0)];
    expect(computeBudgetAllocation(envelopes)).toEqual([]);
  });
});
