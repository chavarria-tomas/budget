/** Full-date (not 'YYYY-MM' period) arithmetic specific to projections' continuous math. */

export function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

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
