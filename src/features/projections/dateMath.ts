/** Continuous-date arithmetic for projections — `shiftDays` now lives in core/period.ts since reports needs it too. */
import { shiftDays } from '../../core/period';
export { shiftDays };

export function daysBetween(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00Z`).getTime();
  const db = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((db - da) / 86_400_000);
}

export function addYears(date: string, years: number): string {
  return shiftDays(date, Math.round(years * 365.25));
}

export function yearsBetween(a: string, b: string): number {
  return daysBetween(a, b) / 365.25;
}
