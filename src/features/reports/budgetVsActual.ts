import type { Envelope } from '../envelopes/types';
import type { Transaction } from '../transactions/types';
import { computeAllEnvelopes } from '../envelopes/rollover';

export interface BudgetVsActualRow {
  name: string;
  budgeted: number;
  spent: number;
  // Index signature only so this satisfies @nivo/bar's BarDatum constraint as-is — the
  // three named fields above are the only ones ever actually read or written.
  [key: string]: string | number;
}

// Matches sankey's MAX_CATEGORY_NODES convention — past this many bars a grouped bar
// chart gets cramped, so the tail folds into "Other" rather than growing sideways.
const MAX_ROWS = 8;

/**
 * Budgeted vs. actual per envelope series, summed over whatever envelope rows the
 * caller passes in (already period-filtered — e.g. this month's rows, or every row in
 * a year). `allTransactions` is deliberately NOT pre-filtered: computeAllEnvelopes
 * resolves each row's own spend from its own `period` internally, so narrowing the
 * transaction list here would just make spend look artificially low for any period
 * outside the caller's filter.
 */
export function computeSpendingVsBudget(envelopesInRange: Envelope[], allTransactions: Transaction[]): BudgetVsActualRow[] {
  const computed = computeAllEnvelopes(envelopesInRange, allTransactions);
  const totals = new Map<string, BudgetVsActualRow>();
  for (const c of computed.values()) {
    const seriesId = c.envelope.seriesId ?? c.envelope.id;
    const existing = totals.get(seriesId);
    if (existing) {
      existing.budgeted += c.envelope.budgeted;
      existing.spent += c.spent;
    } else {
      totals.set(seriesId, { name: c.envelope.name, budgeted: c.envelope.budgeted, spent: c.spent });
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
