import type { Transaction } from '../transactions/types';
import type { Envelope } from './types';

export interface EnvelopeComputed {
  envelope: Envelope;
  spent: number; // positive = net money spent in this category this period
  rolloverIn: number; // can be negative (debt carried from the prior period)
  remaining: number; // budgeted + rolloverIn - spent; becomes next period's rolloverIn
}

function spentForPeriod(transactions: Transaction[], categoryId: string, period: string): number {
  let net = 0;
  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    if (!tx.date.startsWith(period)) continue;
    for (const split of tx.splits) {
      if (split.categoryId !== categoryId) continue;
      net += split.amountUsd ?? 0;
    }
  }
  return net === 0 ? 0 : -net; // avoid a signed -0 leaking into display/equality checks
}

/**
 * Computes spent/rolloverIn/remaining for every envelope of one category, across all
 * periods it has an envelope in. Periods are chained in order, so a gap month with no
 * envelope breaks the rollover chain for that category — by design, since there's
 * nothing to roll into without a budgeted entry to carry forward onto.
 */
export function computeCategoryEnvelopes(
  categoryEnvelopes: Envelope[],
  transactions: Transaction[],
): EnvelopeComputed[] {
  const sorted = [...categoryEnvelopes].sort((a, b) => a.period.localeCompare(b.period));
  const results: EnvelopeComputed[] = [];
  let carry = 0;
  let previousYear: string | null = null;
  for (const envelope of sorted) {
    const year = envelope.period.slice(0, 4);
    // A yearly-recurring goal (see types.ts) resets at each year boundary instead of
    // carrying forward indefinitely like a regular budget or one-time sinking fund —
    // last year's progress toward "Christmas gifts" shouldn't inflate this year's.
    if (envelope.savingsTarget?.recurs === 'yearly' && previousYear !== null && year !== previousYear) {
      carry = 0;
    }
    const spent = spentForPeriod(transactions, envelope.categoryId, envelope.period);
    const rolloverIn = carry;
    const remaining = envelope.budgeted + rolloverIn - spent;
    results.push({ envelope, spent, rolloverIn, remaining });
    carry = remaining;
    previousYear = year;
  }
  return results;
}

/** Computes every envelope across every category in one pass, keyed by envelope id. */
export function computeAllEnvelopes(
  envelopes: Envelope[],
  transactions: Transaction[],
): Map<string, EnvelopeComputed> {
  const byCategory = new Map<string, Envelope[]>();
  for (const envelope of envelopes) {
    const bucket = byCategory.get(envelope.categoryId);
    if (bucket) bucket.push(envelope);
    else byCategory.set(envelope.categoryId, [envelope]);
  }

  const result = new Map<string, EnvelopeComputed>();
  for (const categoryEnvelopes of byCategory.values()) {
    for (const computed of computeCategoryEnvelopes(categoryEnvelopes, transactions)) {
      result.set(computed.envelope.id, computed);
    }
  }
  return result;
}

/** Convenience wrapper for callers (e.g. the Overview page) that just want one period's envelopes. */
export function computeEnvelopesForPeriod(
  envelopes: Envelope[],
  transactions: Transaction[],
  period: string,
): EnvelopeComputed[] {
  return [...computeAllEnvelopes(envelopes, transactions).values()].filter(
    (c) => c.envelope.period === period,
  );
}
