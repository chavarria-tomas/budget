import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';

export interface BudgetVsActualRow {
  name: string;
  budgeted: number;
  spent: number;
  // Index signature only so this satisfies @nivo/bar's BarDatum constraint as-is — the
  // three named fields above are the only ever actually read or written.
  [key: string]: string | number;
}

// Matches sankey's MAX_CATEGORY_NODES convention — past this many bars a grouped bar
// chart gets cramped, so the tail folds into "Other" rather than growing sideways.
const MAX_ROWS = 8;

/**
 * Budgeted vs. actual per envelope series, summed over whatever envelope rows the
 * caller passes in (already period-filtered — e.g. this month's rows, or every row in
 * a year). `spent` here is deliberately GROSS outflow only (same as every other
 * spending report — computeSpendingTreemap, computeSpendingByPayee, etc.) rather than
 * the net-of-refunds figure envelope rollover tracking uses elsewhere (EnvelopeList,
 * the Overview burn-down): a "money in" transaction assigned to an envelope (e.g. a
 * paycheck, or a refund) correctly reduces how much budget that envelope has left to
 * spend, but it isn't itself spending, so it has no business showing as negative
 * spend in a chart titled "Spending vs budget".
 */
export function computeSpendingVsBudget(envelopesInRange: Envelope[], allTransactions: Transaction[]): BudgetVsActualRow[] {
  const totals = new Map<string, BudgetVsActualRow>();
  const periodsBySeries = new Map<string, Set<string>>();
  for (const envelope of envelopesInRange) {
    const seriesId = envelope.seriesId ?? envelope.id;
    const existing = totals.get(seriesId);
    if (existing) existing.budgeted += envelope.budgeted;
    else totals.set(seriesId, { name: envelope.name, budgeted: envelope.budgeted, spent: 0 });
    const periods = periodsBySeries.get(seriesId) ?? new Set<string>();
    periods.add(envelope.period);
    periodsBySeries.set(seriesId, periods);
  }

  for (const tx of allTransactions) {
    if (tx.isTransfer) continue;
    const period = tx.date.slice(0, 7);
    for (const split of tx.splits) {
      const row = totals.get(split.envelopeId);
      if (!row || !periodsBySeries.get(split.envelopeId)?.has(period)) continue;
      row.spent += Math.max(0, -(split.amountUsd ?? 0));
    }
  }

  const rows = [...totals.values()].sort((a, b) => b.spent - a.spent);
  if (rows.length <= MAX_ROWS) return rows;
  const other = rows
    .slice(MAX_ROWS)
    .reduce((acc, r) => ({ name: 'Other', budgeted: acc.budgeted + r.budgeted, spent: acc.spent + r.spent }), {
      name: 'Other',
      budgeted: 0,
      spent: 0,
    });
  return [...rows.slice(0, MAX_ROWS), other];
}
