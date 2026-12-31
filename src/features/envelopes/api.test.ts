import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { upsertEnvelope, retryEnvelopeFx, copyEnvelopesToPeriod } from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-envelopes-api-${dbCounter++}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('upsertEnvelope — FX resolution', () => {
  it('resolves immediately for USD, no network call needed', async () => {
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'USD' });
    const [envelope] = await db.envelopes.toArray();
    expect(envelope.budgeted).toBe(400);
    expect(envelope.fxStatus).toBe('resolved');
  });

  it('locks the rate to the period\'s first day, not the current date', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ amount: 1, base: 'SGD', date: '2026-12-01', rates: { USD: 0.75 } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'SGD' });

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/2026-12-01?'), expect.anything());
    const [envelope] = await db.envelopes.toArray();
    expect(envelope.budgeted).toBeCloseTo(300);
    expect(envelope.currency).toBe('SGD');
    expect(envelope.budgetedOriginal).toBe(400);
  });

  it('falls back to treating budgetedOriginal as the USD figure when the FX lookup fails, never blocking the save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'SGD' });

    const [envelope] = await db.envelopes.toArray();
    expect(envelope.fxStatus).toBe('pending');
    expect(envelope.budgeted).toBe(400); // placeholder, not the true converted figure yet
    expect(envelope.budgetedOriginal).toBe(400); // original-currency amount never lost
  });

  it('updates the same envelope in place on a second call for the same category/period', async () => {
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'USD' });
    const firstId = (await db.envelopes.toArray())[0].id;
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 450, currency: 'USD' });

    const envelopes = await db.envelopes.toArray();
    expect(envelopes).toHaveLength(1);
    expect(envelopes[0].id).toBe(firstId);
    expect(envelopes[0].budgeted).toBe(450);
  });
});

describe('retryEnvelopeFx', () => {
  it('resolves a previously-pending envelope once the rate becomes available', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'SGD' });
    const [pending] = await db.envelopes.toArray();
    expect(pending.fxStatus).toBe('pending');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'SGD', date: '2026-12-01', rates: { USD: 0.75 } }),
      }),
    );
    expect(await retryEnvelopeFx(db, pending.id)).toBe(true);
    const [resolved] = await db.envelopes.toArray();
    expect(resolved.budgeted).toBeCloseTo(300);
  });

  it('is a no-op when nothing is pending', async () => {
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-12', budgetedOriginal: 400, currency: 'USD' });
    const [envelope] = await db.envelopes.toArray();
    expect(await retryEnvelopeFx(db, envelope.id)).toBe(false);
  });
});

describe('copyEnvelopesToPeriod', () => {
  it('re-resolves the FX rate fresh for the target period instead of reusing the source USD figure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'SGD', date: '2026-11-01', rates: { USD: 0.7 } }),
      }),
    );
    await upsertEnvelope(db, { categoryId: 'cat-a', period: '2026-11', budgetedOriginal: 400, currency: 'SGD' });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'SGD', date: '2026-12-01', rates: { USD: 0.75 } }),
      }),
    );
    const copied = await copyEnvelopesToPeriod(db, '2026-11', '2026-12');
    expect(copied).toBe(1);

    const decEnvelope = await db.envelopes.where('period').equals('2026-12').first();
    expect(decEnvelope?.budgetedOriginal).toBe(400); // same original amount
    expect(decEnvelope?.budgeted).toBeCloseTo(300); // but re-locked to December's rate, not November's 280
  });
});
