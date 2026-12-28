// frankfurter.app now 301-redirects here — and that redirect hop breaks the browser's
// CORS check, failing every lookup regardless of network conditions. Call the current
// domain directly instead of relying on the redirect.
const BASE_URL = 'https://api.frankfurter.dev/v1';
// Generous for a request that only ever runs in the background of a save (never
// blocks it) — mobile/cellular connections can be slow on a first request to a domain,
// and a save that lands as "pending" when offline is fine, but timing out while
// genuinely online just means an avoidable extra manual retry.
const TIMEOUT_MS = 12_000;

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
