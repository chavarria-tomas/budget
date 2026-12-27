const BASE_URL = 'https://api.frankfurter.app';
const TIMEOUT_MS = 5000;

interface FrankfurterResponse {
  amount: number;
  base: string;
  date: string;
  rates: Record<string, number>;
}

/**
 * Looks up the rate for 1 unit of `from` in `to`, as of `date`. Returns null on any
 * failure (offline, timeout, unsupported currency, non-OK response) — callers treat
 * that uniformly as "try again later," never as a reason to block saving data.
 * Frankfurter is ECB-based, free, and requires no API key or registration — the request
 * only ever carries a currency pair and date, never the transaction amount.
 */
export async function fetchRate(date: string, from: string, to: string): Promise<number | null> {
  if (from === to) return 1;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = `${BASE_URL}/${date}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as FrankfurterResponse;
    return data.rates[to] ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
