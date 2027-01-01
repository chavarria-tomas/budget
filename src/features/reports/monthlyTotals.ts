import { currentPeriod, shiftPeriod, formatPeriodLabel } from '../../core/period';
import type { Transaction } from '../transactions/types';

export interface MonthlyTotal {
  period: string; // 'YYYY-MM'
  label: string; // e.g. "January 2026"
  income: number;
  spend: number;
  // Index signature only so this satisfies @nivo/bar's BarDatum constraint as-is.
  [key: string]: string | number;
}

/**
 * One point per month, oldest to newest, for the `monthsBack` months ending at (and
 * including) `asOfPeriod`. Every month in the window is present even with zero
 * activity, so a bar/line chart never silently skips a quiet month. Shared by both the
 * "spending by month" and "income vs. spending" charts — they just read different
 * fields off the same series, so the monthly walk over transactions only happens once.
 */
export function computeMonthlyTotals(
  transactions: Transaction[],
  monthsBack = 12,
  asOfPeriod: string = currentPeriod(),
): MonthlyTotal[] {
  const periods: string[] = [];
  for (let i = monthsBack - 1; i >= 0; i--) periods.push(shiftPeriod(asOfPeriod, -i));

  const totals = new Map<string, { income: number; spend: number }>();
  for (const period of periods) totals.set(period, { income: 0, spend: 0 });

  for (const tx of transactions) {
    if (tx.isTransfer || tx.amountUsd === null) continue;
    const bucket = totals.get(tx.date.slice(0, 7));
    if (!bucket) continue; // outside the window
    if (tx.amountUsd > 0) bucket.income += tx.amountUsd;
    else bucket.spend += -tx.amountUsd;
  }

  return periods.map((period) => {
    const bucket = totals.get(period)!;
    return { period, label: formatPeriodLabel(period), income: bucket.income, spend: bucket.spend };
  });
}
