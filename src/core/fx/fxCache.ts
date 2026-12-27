import type { BudgetDB } from '../db/schema';
import { fetchRate } from './frankfurter';

export interface RateResolution {
  status: 'resolved' | 'pending';
  rate: number | null;
}

function cacheKey(date: string, currency: string): string {
  return `${date}:${currency}`;
}

/** Resolves 1 unit of `currency` to USD as of `date`, using a local daily cache first. */
export async function resolveRate(db: BudgetDB, date: string, currency: string): Promise<RateResolution> {
  if (currency === 'USD') return { status: 'resolved', rate: 1 };

  const key = cacheKey(date, currency);
  const cached = await db.fxRates.get(key);
  if (cached) return { status: 'resolved', rate: cached.rate };

  const rate = await fetchRate(date, currency, 'USD');
  if (rate === null) return { status: 'pending', rate: null };

  await db.fxRates.put({ key, rate, fetchedAt: Date.now() });
  return { status: 'resolved', rate };
}
