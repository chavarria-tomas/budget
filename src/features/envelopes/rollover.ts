import type { Transaction } from '../transactions/types';
import type { Envelope } from './types';

export interface EnvelopeComputed {
  envelope: Envelope;
  spent: number; // positive = net money spent in this category this period
  rolloverIn: number; // can be negative (debt carried from the prior period)
  remaining: number; // budgeted + rolloverIn - spent; becomes next period's rolloverIn
}

function spentForPeriod(transactions: Transaction[], seriesId: string, period: string): number {
  let net = 0;
  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    if (!tx.date.startsWith(period)) continue;
    for (const split of tx.splits) {
      if (split.envelopeId !== seriesId) continue;
      net += split.amountUsd ?? 0;
    }
  }
  return net === 0 ? 0 : -net; // avoid a signed -0 leaking into display/equality checks
}

/**
 * Computes spent/rolloverIn/remaining for every row of one envelope series, across all
 * periods it has a row in. Periods are chained in order, so a gap month with no row
 * breaks the rollover chain for that series — by design, since there's nothing to roll
 * into without a budgeted entry to carry forward onto.
 */
export function computeSeriesEnvelopes(
  seriesEnvelopes: Envelope[],
  transactions: Transaction[],
): EnvelopeComputed[] {
  const sorted = [...seriesEnvelopes].sort((a, b) => a.period.localeCompare(b.period));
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
    const spent = spentForPeriod(transactions, envelope.seriesId, envelope.period);
    const rolloverIn = carry;
    const remaining = envelope.budgeted + rolloverIn - spent;
    results.push({ envelope, spent, rolloverIn, remaining });
    carry = remaining;
    previousYear = year;
  }
  return results;
}

/** Computes every envelope across every series in one pass, keyed by envelope (row) id. */
export function computeAllEnvelopes(
  envelopes: Envelope[],
  transactions: Transaction[],
): Map<string, EnvelopeComputed> {
  const bySeries = new Map<string, Envelope[]>();
  for (const envelope of envelopes) {
    // Falls back to the row's own id — a legacy envelope (pre-dating the "envelopes
    // get their own name/series" redesign) has no seriesId at all until
    // backfillEnvelopeIdentity fixes it; without this, every such row would bucket
    // together under one shared `undefined` key instead of staying as distinct series.
    const seriesId = envelope.seriesId ?? envelope.id;
    const bucket = bySeries.get(seriesId);
    if (bucket) bucket.push(envelope);
    else bySeries.set(seriesId, [envelope]);
  }

  const result = new Map<string, EnvelopeComputed>();
  for (const seriesEnvelopes of bySeries.values()) {
    for (const computed of computeSeriesEnvelopes(seriesEnvelopes, transactions)) {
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
