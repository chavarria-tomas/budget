import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from '../events/append';
import { materializeEntity } from '../events/reducer';
import { runCompaction } from './compactionEngine';
import { eventToRow } from '../sync/eventsSheetFormat';
import * as sheetsClient from '../sync/sheetsClient';

vi.mock('../sync/sheetsClient', () => ({
  getValues: vi.fn(),
  appendValues: vi.fn(),
  updateValues: vi.fn(),
  clearValues: vi.fn(),
  ensureSheetExists: vi.fn(),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const OLD_TIME = NOW - 3 * 365 * DAY_MS;

let db: BudgetDB;
let dbCounter = 0;
// Shared in-memory stand-in for the archive tab so post-write verification sees a
// real write, same pattern as archiveJob.test.ts and sync/twoDeviceSync.test.ts.
let archiveRows: string[][] = [];

beforeEach(() => {
  db = new BudgetDB(`test-compaction-${dbCounter++}`);
  archiveRows = [];
  vi.mocked(sheetsClient.ensureSheetExists).mockReset().mockResolvedValue(undefined);
  vi.mocked(sheetsClient.appendValues).mockReset().mockImplementation(async (_t, _id, range, values) => {
    if (range.startsWith('Archive')) archiveRows.push(...(values as unknown[][]).map((r) => r.map(String)));
  });
  vi.mocked(sheetsClient.updateValues).mockReset().mockResolvedValue(undefined);
  vi.mocked(sheetsClient.clearValues).mockReset().mockResolvedValue(undefined);
});

describe('runCompaction', () => {
  it('keeps the read model intact for an entity whose entire history predates the cutoff', async () => {
    // A category created and never touched since — entirely pre-cutoff — must survive
    // compaction (this is the exact bug the snapshot-insertion fix addresses).
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' });
    // Backdate the event's HLC directly so it reads as old enough to archive
    await db.events.where('entityId').equals(catId).modify({ hlc: { wallTime: OLD_TIME, logical: 0, deviceId: 'device-a' } });

    const oldEventRow = (await db.events.toArray())[0];
    vi.mocked(sheetsClient.getValues).mockImplementation(async (_t, _id, range) => {
      if (range.startsWith('Events')) return [eventToRow(oldEventRow).map(String)];
      if (range.startsWith('Archive')) return archiveRows;
      return [];
    });

    const result = await runCompaction(db, 'token', 'sheet-1');
    expect(result).not.toBeNull();

    // Local event log was pruned of the old raw event...
    expect(await db.events.where('entityId').equals(catId).count()).toBe(1); // the new snapshot replaces it
    // ...but a rebuild from the (now-compacted) local event log still produces the
    // correct read model — proving the entity didn't silently vanish.
    await db.categories.clear();
    await materializeEntity(db, 'category', catId);
    expect(await db.categories.get(catId)).toEqual({ id: catId, name: 'Groceries' });
  });

  it('resets the local sync cursor to match the rewritten Events tab', async () => {
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' });
    await db.events.where('entityId').equals(catId).modify({ hlc: { wallTime: OLD_TIME, logical: 0, deviceId: 'device-a' } });

    const oldEventRow = (await db.events.toArray())[0];
    vi.mocked(sheetsClient.getValues).mockImplementation(async (_t, _id, range) => {
      if (range.startsWith('Events')) return [eventToRow(oldEventRow).map(String)];
      if (range.startsWith('Archive')) return archiveRows;
      return [];
    });

    const result = await runCompaction(db, 'token', 'sheet-1');
    const cursor = await db.meta.get('sheetsRowCursor');
    expect(cursor?.value).toBe(result?.totalHotRows);
  });

  it('returns null and changes nothing locally when there is nothing old enough to compact', async () => {
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' }); // fresh, not backdated

    const freshRow = (await db.events.toArray())[0];
    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(freshRow).map(String)]);

    const countBefore = await db.events.count();
    const result = await runCompaction(db, 'token', 'sheet-1');
    expect(result).toBeNull();
    expect(await db.events.count()).toBe(countBefore);
  });
});
