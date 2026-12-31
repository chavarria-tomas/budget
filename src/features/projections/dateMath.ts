/** Continuous-date arithmetic for projections — shiftDays/daysBetween live in core/period.ts since reports needs them too. */
import { shiftDays, daysBetween } from '../../core/period';
export { shiftDays, daysBetween };

export function addYears(date: string, years: number): string {
  return shiftDays(date, Math.round(years * 365.25));
}

export function yearsBetween(a: string, b: string): number {
  return daysBetween(a, b) / 365.25;
}
