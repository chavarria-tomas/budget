import type { Transaction } from './types';

/**
 * Suggests an envelope based on what was used last time for this payee. Deliberately
 * derived from existing transaction history rather than a separate learned-mapping
 * table — no new event type or storage needed, and it's always consistent with
 * whatever the user has actually entered.
 */
export function suggestEnvelopeForPayee(
  transactions: Transaction[],
  payee: string,
): string | undefined {
  const normalized = payee.trim().toLowerCase();
  if (!normalized) return undefined;

  const matches = transactions.filter((t) => (t.payee ?? '').trim().toLowerCase() === normalized);
  if (matches.length === 0) return undefined;

  const mostRecent = matches.reduce((a, b) => (a.date >= b.date ? a : b));
  return mostRecent.splits[0]?.envelopeId;
}
