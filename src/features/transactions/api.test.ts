import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import {
  createTransaction,
  deleteAllTransactions,
  retryFxForTransaction,
  resolvePendingTransactions,
  markFxOriginalOnly,
} from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-tx-fx-${dbCounter++}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function makeCategory(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'category', id, 'create', { id, name });
  return id;
}

describe('createTransaction — FX resolution', () => {
  it('resolves immediately when the live lookup succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'EUR', date: '2026-01-15', rates: { USD: 1.1 } }),
      }),
    );
    const envelopeId = await makeCategory('Travel');

    const id = await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -100,
      currency: 'EUR',
      splits: [{ envelopeId, amountOriginal: -100 }],
      isTransfer: false,
    });

    const tx = await db.transactions.get(id);
    expect(tx?.fxStatus).toBe('resolved');
    expect(tx?.amountUsd).toBeCloseTo(-110);
    expect(tx?.splits[0].amountUsd).toBeCloseTo(-110);
  });

  it('falls back to pending without throwing when offline, never blocking the save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const envelopeId = await makeCategory('Travel');

    const id = await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -100,
      currency: 'EUR',
      splits: [{ envelopeId, amountOriginal: -100 }],
      isTransfer: false,
    });

    const tx = await db.transactions.get(id);
    expect(tx?.fxStatus).toBe('pending');
    expect(tx?.amountUsd).toBeNull();
    expect(tx?.splits[0].amountUsd).toBeNull();
  });
});

describe('retryFxForTransaction / resolvePendingTransactions', () => {
  it('resolves a pending transaction once the network is available again', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const envelopeId = await makeCategory('Travel');
    const id = await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -50,
      currency: 'GBP',
      splits: [{ envelopeId, amountOriginal: -50 }],
      isTransfer: false,
    });
    expect((await db.transactions.get(id))?.fxStatus).toBe('pending');

    vi.unstubAllGlobals();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'GBP', date: '2026-01-15', rates: { USD: 1.25 } }),
      }),
    );

    const resolved = await retryFxForTransaction(db, id);
    expect(resolved).toBe(true);
    const tx = await db.transactions.get(id);
    expect(tx?.fxStatus).toBe('resolved');
    expect(tx?.amountUsd).toBeCloseTo(-62.5);
  });

  it('resolvePendingTransactions sweeps every pending transaction in one pass', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const envelopeId = await makeCategory('Travel');
    await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -10,
      currency: 'EUR',
      splits: [{ envelopeId, amountOriginal: -10 }],
      isTransfer: false,
    });
    await createTransaction(db, {
      date: '2026-01-16',
      amountOriginal: -20,
      currency: 'EUR',
      splits: [{ envelopeId, amountOriginal: -20 }],
      isTransfer: false,
    });

    vi.unstubAllGlobals();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ amount: 1, base: 'EUR', date: '2026-01-15', rates: { USD: 1.1 } }),
      }),
    );

    const resolvedCount = await resolvePendingTransactions(db);
    expect(resolvedCount).toBe(2);
    const statuses = (await db.transactions.toArray()).map((t) => t.fxStatus);
    expect(statuses).toEqual(['resolved', 'resolved']);
  });

  it('markFxOriginalOnly stops a transaction from being retried', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const envelopeId = await makeCategory('Travel');
    const id = await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -10,
      currency: 'EUR',
      splits: [{ envelopeId, amountOriginal: -10 }],
      isTransfer: false,
    });

    await markFxOriginalOnly(db, id);
    expect((await db.transactions.get(id))?.fxStatus).toBe('original-only');

    vi.unstubAllGlobals();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ amount: 1, base: 'EUR', date: '2026-01-15', rates: { USD: 1.1 } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const resolvedCount = await resolvePendingTransactions(db);
    expect(resolvedCount).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('deleteAllTransactions', () => {
  it('removes every transaction but leaves the category that held them', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const categoryId = await makeCategory('Groceries');
    const envelopeId = categoryId;
    await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -10,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -10 }],
      isTransfer: false,
    });
    await createTransaction(db, {
      date: '2026-01-16',
      amountOriginal: -20,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -20 }],
      isTransfer: false,
    });

    const deleted = await deleteAllTransactions(db);

    expect(deleted).toBe(2);
    expect(await db.transactions.count()).toBe(0);
    expect(await db.categories.get(categoryId)).toBeDefined();
  });

  it('returns 0 and does nothing when there are no transactions', async () => {
    expect(await deleteAllTransactions(db)).toBe(0);
  });
});
