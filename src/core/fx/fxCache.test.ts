import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { resolveRate } from './fxCache';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-fx-${dbCounter++}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveRate', () => {
  it('short-circuits to rate 1 for USD without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await resolveRate(db, '2026-01-15', 'USD');
    expect(result).toEqual({ status: 'resolved', rate: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches and caches a rate on first lookup, then reuses the cache without a second fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ amount: 1, base: 'EUR', date: '2026-01-15', rates: { USD: 1.08 } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await resolveRate(db, '2026-01-15', 'EUR');
    expect(first).toEqual({ status: 'resolved', rate: 1.08 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await resolveRate(db, '2026-01-15', 'EUR');
    expect(second).toEqual({ status: 'resolved', rate: 1.08 });
    expect(fetchMock).toHaveBeenCalledTimes(1); // cache hit, no second network call
  });

  it('falls back to pending, without throwing, when the network call fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('offline')),
    );

    const result = await resolveRate(db, '2026-01-15', 'EUR');
    expect(result).toEqual({ status: 'pending', rate: null });
  });

  it('falls back to pending when the response is not ok (e.g. unsupported currency)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }),
    );

    const result = await resolveRate(db, '2026-01-15', 'XYZ');
    expect(result).toEqual({ status: 'pending', rate: null });
  });

  it('does not cache a failed lookup, so a later retry can succeed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ amount: 1, base: 'EUR', date: '2026-01-15', rates: { USD: 1.08 } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    expect(await resolveRate(db, '2026-01-15', 'EUR')).toEqual({ status: 'pending', rate: null });
    expect(await resolveRate(db, '2026-01-15', 'EUR')).toEqual({ status: 'resolved', rate: 1.08 });
  });
});
