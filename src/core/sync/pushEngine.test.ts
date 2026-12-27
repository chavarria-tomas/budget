import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { pushPendingEvents, countPendingEvents } from './pushEngine';
import * as sheetsClient from './sheetsClient';
import type { Event } from '../events/types';

vi.mock('./sheetsClient', () => ({
  appendValues: vi.fn(),
}));

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-push-${dbCounter++}`);
  vi.mocked(sheetsClient.appendValues).mockReset().mockResolvedValue(undefined);
});

function makeEvent(overrides: Partial<Event> & { id: string; hlc: Event['hlc'] }): Event {
  return {
    deviceId: 'device-a',
    createdAt: overrides.hlc.wallTime,
    entityType: 'category',
    entityId: overrides.id,
    op: 'create',
    payload: { id: overrides.id, name: overrides.id },
    schemaVersion: 1,
    synced: 0,
    ...overrides,
  };
}

describe('pushPendingEvents', () => {
  it('pushes only unsynced events, in HLC order, and marks them synced', async () => {
    await db.events.bulkAdd([
      makeEvent({ id: 'late', hlc: { wallTime: 200, logical: 0, deviceId: 'device-a' } }),
      makeEvent({ id: 'early', hlc: { wallTime: 100, logical: 0, deviceId: 'device-a' } }),
      makeEvent({ id: 'already-synced', hlc: { wallTime: 50, logical: 0, deviceId: 'device-a' }, synced: 1 }),
    ]);

    const pushed = await pushPendingEvents(db, 'token', 'sheet-1');
    expect(pushed).toBe(2);

    const callArgs = vi.mocked(sheetsClient.appendValues).mock.calls[0];
    const pushedRows = callArgs[3] as unknown[][];
    expect(pushedRows.map((r) => r[0])).toEqual(['early', 'late']); // HLC order, not insertion order

    expect((await db.events.get('already-synced'))?.synced).toBe(1);
    const allSynced = await db.events.where('synced').equals(0).count();
    expect(allSynced).toBe(0);
  });

  it('does nothing and makes no network call when there is nothing pending', async () => {
    const pushed = await pushPendingEvents(db, 'token', 'sheet-1');
    expect(pushed).toBe(0);
    expect(sheetsClient.appendValues).not.toHaveBeenCalled();
  });

  it('chunks pushes past the per-request limit', async () => {
    const events = Array.from({ length: 250 }, (_, i) =>
      makeEvent({ id: `evt-${i}`, hlc: { wallTime: i, logical: 0, deviceId: 'device-a' } }),
    );
    await db.events.bulkAdd(events);

    const pushed = await pushPendingEvents(db, 'token', 'sheet-1');
    expect(pushed).toBe(250);
    expect(sheetsClient.appendValues).toHaveBeenCalledTimes(2);
    const firstChunk = vi.mocked(sheetsClient.appendValues).mock.calls[0][3] as unknown[][];
    const secondChunk = vi.mocked(sheetsClient.appendValues).mock.calls[1][3] as unknown[][];
    expect(firstChunk).toHaveLength(200);
    expect(secondChunk).toHaveLength(50);
  });

  it('leaves the first chunk marked synced even if a later chunk fails, and propagates the error', async () => {
    const events = Array.from({ length: 250 }, (_, i) =>
      makeEvent({ id: `evt-${i}`, hlc: { wallTime: i, logical: 0, deviceId: 'device-a' } }),
    );
    await db.events.bulkAdd(events);

    vi.mocked(sheetsClient.appendValues)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('network down'));

    await expect(pushPendingEvents(db, 'token', 'sheet-1')).rejects.toThrow('network down');

    const stillPending = await countPendingEvents(db);
    expect(stillPending).toBe(50); // second chunk never got marked synced
  });
});
