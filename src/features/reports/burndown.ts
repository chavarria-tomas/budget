import { shiftDays, daysBetween, todayISO } from '../../core/period';
import type { Transaction } from '../transactions/types';

export interface BurndownPoint {
  date: string;
  idealRemaining: number; // straight-line pace from `target` at periodStart to 0 at periodEnd
  actualRemaining: number | null; // target - cumulative spend so far; null after asOfDate (no future actuals)
}

export interface BurndownResult {
  series: BurndownPoint[];
  isOverPace: boolean; // actual remaining today is already below the ideal pace line
  projectedTotal: number; // today's daily average spend rate extrapolated across the full period
}

function spendOnDate(transactions: Transaction[], date: string): number {
  let total = 0;
  for (const tx of transactions) {
    if (tx.isTransfer || tx.date !== date || tx.amountUsd === null || tx.amountUsd >= 0) continue;
    total += -tx.amountUsd;
  }
  return total;
}

/**
 * One point per day in [periodStart, periodEnd]. Reused for both the monthly and
 * yearly burn-down — only the target/bounds differ between the two call sites.
 */
export function computeBurndown(
  transactions: Transaction[],
  target: number,
  periodStart: string,
  periodEnd: string,
  asOfDate: string = todayISO(),
): BurndownResult {
  const totalDays = Math.max(1, daysBetween(periodStart, periodEnd));
  const numPoints = totalDays + 1;
  const series: BurndownPoint[] = [];
  let cumulativeSpend = 0;

  for (let i = 0; i < numPoints; i++) {
    const date = shiftDays(periodStart, i);
    const idealRemaining = target * (1 - i / totalDays);

    let actualRemaining: number | null = null;
    if (date <= asOfDate) {
      cumulativeSpend += spendOnDate(transactions, date);
      actualRemaining = target - cumulativeSpend;
    }

    series.push({ date, idealRemaining, actualRemaining });
  }

  const daysElapsed = series.filter((p) => p.actualRemaining !== null).length;
  // idealRemaining[i] marks the START of day i (nothing spent yet that day), while
  // cumulativeSpend already includes the FULL day once it's in the series — comparing
  // the two directly at the same index compares "before today" against "after today"
  // and falsely flags any spending at all on day one as over pace. Comparing instead
  // against the ideal line's value after `daysElapsed` whole days (same convention
  // projectedTotal's dailyAverage already uses) lines both sides up on the same day.
  const idealAfterDaysElapsed = target * (1 - daysElapsed / numPoints);
  const isOverPace = daysElapsed > 0 ? target - cumulativeSpend < idealAfterDaysElapsed : false;

  const dailyAverage = daysElapsed > 0 ? cumulativeSpend / daysElapsed : 0;
  const projectedTotal = dailyAverage * numPoints;

  return { series, isOverPace, projectedTotal };
}
