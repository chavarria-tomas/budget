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

  const lastActual = [...series].reverse().find((p) => p.actualRemaining !== null);
  const isOverPace = lastActual ? lastActual.actualRemaining! < lastActual.idealRemaining : false;

  const daysElapsed = series.filter((p) => p.actualRemaining !== null).length;
  const dailyAverage = daysElapsed > 0 ? cumulativeSpend / daysElapsed : 0;
  const projectedTotal = dailyAverage * numPoints;

  return { series, isOverPace, projectedTotal };
}
