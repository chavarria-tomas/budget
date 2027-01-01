import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { upsertEnvelope, retryEnvelopeFx, copyEnvelopesToPeriod, listEnvelopeSeries, backfillEnvelopeIdentity } from './api';
import { createCategory } from '../categories/api';
import type { Envelope } from './types';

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
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'USD',
    });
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

    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'SGD',
    });

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/2026-12-01?'), expect.anything());
    const [envelope] = await db.envelopes.toArray();
    expect(envelope.budgeted).toBeCloseTo(300);
    expect(envelope.currency).toBe('SGD');
    expect(envelope.budgetedOriginal).toBe(400);
  });

  it('falls back to treating budgetedOriginal as the USD figure when the FX lookup fails, never blocking the save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'SGD',
    });

    const [envelope] = await db.envelopes.toArray();
    expect(envelope.fxStatus).toBe('pending');
    expect(envelope.budgeted).toBe(400); // placeholder, not the true converted figure yet
    expect(envelope.budgetedOriginal).toBe(400); // original-currency amount never lost
  });

  it('updates the same envelope in place when its id is passed', async () => {
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'USD',
    });
    const first = (await db.envelopes.toArray())[0];
    await upsertEnvelope(db, first.id, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 450,
      currency: 'USD',
    });

    const envelopes = await db.envelopes.toArray();
    expect(envelopes).toHaveLength(1);
    expect(envelopes[0].id).toBe(first.id);
    expect(envelopes[0].seriesId).toBe(first.id); // a brand new series' seriesId equals its own id
    expect(envelopes[0].budgeted).toBe(450);
  });

  it('keeps each envelope its own series, even sharing a category and period', async () => {
    await upsertEnvelope(db, undefined, {
      name: 'Rent',
      categoryId: 'cat-home',
      period: '2026-12',
      budgetedOriginal: 1500,
      currency: 'USD',
    });
    await upsertEnvelope(db, undefined, {
      name: 'Utilities',
      categoryId: 'cat-home',
      period: '2026-12',
      budgetedOriginal: 100,
      currency: 'USD',
    });

    const envelopes = await db.envelopes.toArray();
    expect(envelopes).toHaveLength(2);
    expect(new Set(envelopes.map((e) => e.seriesId)).size).toBe(2);
  });
});

describe('retryEnvelopeFx', () => {
  it('resolves a previously-pending envelope once the rate becomes available', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'SGD',
    });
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
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 400,
      currency: 'USD',
    });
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
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-11',
      budgetedOriginal: 400,
      currency: 'SGD',
    });
    const [original] = await db.envelopes.toArray();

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
    expect(decEnvelope?.seriesId).toBe(original.seriesId); // same series, new period row
    expect(decEnvelope?.id).not.toBe(original.id); // a distinct row, though
  });

  it('skips a series that already has a row in the target period', async () => {
    const seriesId = crypto.randomUUID();
    await upsertEnvelope(db, undefined, {
      seriesId,
      name: 'Rent',
      categoryId: 'cat-home',
      period: '2026-11',
      budgetedOriginal: 1500,
      currency: 'USD',
    });
    await upsertEnvelope(db, undefined, {
      seriesId,
      name: 'Rent',
      categoryId: 'cat-home',
      period: '2026-12',
      budgetedOriginal: 1600,
      currency: 'USD',
    });

    const copied = await copyEnvelopesToPeriod(db, '2026-11', '2026-12');
    expect(copied).toBe(0);
    const decEnvelope = await db.envelopes.where('period').equals('2026-12').first();
    expect(decEnvelope?.budgetedOriginal).toBe(1600); // untouched
  });
});

describe('listEnvelopeSeries', () => {
  it('returns one entry per series, using the latest period\'s name/category', async () => {
    await upsertEnvelope(db, undefined, {
      name: 'Groceries',
      categoryId: 'cat-a',
      period: '2026-11',
      budgetedOriginal: 400,
      currency: 'USD',
    });
    const [original] = await db.envelopes.toArray();
    await upsertEnvelope(db, undefined, {
      seriesId: original.seriesId,
      name: 'Food',
      categoryId: 'cat-a',
      period: '2026-12',
      budgetedOriginal: 450,
      currency: 'USD',
    });

    const series = await listEnvelopeSeries(db);
    expect(series).toEqual([{ seriesId: original.seriesId, name: 'Food', categoryId: 'cat-a' }]);
  });
});

describe('backfillEnvelopeIdentity', () => {
  // Simulates a row whose last recorded event predates the "envelopes get their own
  // name/series" redesign — materialized straight into the table (bypassing
  // upsertEnvelope, which always writes both fields today) rather than through an
  // event, since that's exactly the shape old event-sourced history actually
  // produces: no `name`, no `seriesId` key at all, even though the Envelope type
  // claims both are always present.
  function legacyEnvelope(id: string, categoryId: string): Envelope {
    return { id, categoryId, period: '2026-11', budgeted: 100 } as unknown as Envelope;
  }

  it('backfills seriesId from the row\'s own id and name from its category', async () => {
    const categoryId = await createCategory(db, 'Groceries');
    await db.envelopes.add(legacyEnvelope('legacy-1', categoryId));

    await backfillEnvelopeIdentity(db);

    const fixed = await db.envelopes.get('legacy-1');
    expect(fixed?.seriesId).toBe('legacy-1');
    expect(fixed?.name).toBe('Groceries');
  });

  it('falls back to a generic name when the category no longer exists', async () => {
    await db.envelopes.add(legacyEnvelope('legacy-2', 'missing-category'));

    await backfillEnvelopeIdentity(db);

    expect((await db.envelopes.get('legacy-2'))?.name).toBe('Envelope');
  });

  it('leaves an already-fixed envelope untouched', async () => {
    const { id } = await upsertEnvelope(db, undefined, {
      name: 'Rent',
      categoryId: 'cat-a',
      period: '2026-11',
      budgetedOriginal: 500,
      currency: 'USD',
    });

    await backfillEnvelopeIdentity(db);

    const events = await db.events.where('entityId').equals(id).toArray();
    expect(events).toHaveLength(1); // just the original create — no redundant backfill update
  });
});
