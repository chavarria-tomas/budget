import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from '../events/append';
import { pushPendingEvents } from './pushEngine';
import { pullNewEvents } from './pullEngine';
import * as sheetsClient from './sheetsClient';

// A minimal in-memory stand-in for the real Events tab: push appends rows here,
// pull reads rows back from here — shared across both simulated devices in each
// test, exactly like two real devices syncing through one real spreadsheet.
let sheetRows: string[][] = [];

vi.mock('./sheetsClient', () => ({
  appendValues: vi.fn(),
  getValues: vi.fn(),
}));

beforeEach(() => {
  sheetRows = [];
  vi.mocked(sheetsClient.appendValues).mockImplementation(async (_token, _id, _range, values) => {
    sheetRows.push(...(values as unknown[][]).map((row) => row.map(String)));
  });
  vi.mocked(sheetsClient.getValues).mockImplementation(async (_token, _id, range) => {
    const match = /!A(\d+):J/.exec(range);
    const startRow = match ? Number(match[1]) : 2;
    const startIndex = startRow - 2; // row 2 is the first data row (row 1 is the header)
    return sheetRows.slice(Math.max(0, startIndex));
  });
});

async function sync(db: BudgetDB) {
  await pushPendingEvents(db, 'token', 'sheet-1');
  await pullNewEvents(db, 'token', 'sheet-1');
}

describe('two-device sync convergence', () => {
  it('propagates a category created on device A to device B', async () => {
    const deviceA = new BudgetDB('test-2dev-a-1');
    const deviceB = new BudgetDB('test-2dev-b-1');

    const catId = crypto.randomUUID();
    await appendEvent(deviceA, 'category', catId, 'create', { id: catId, name: 'Groceries' });
    await sync(deviceA);
    await sync(deviceB);

    expect(await deviceB.categories.get(catId)).toEqual({ id: catId, name: 'Groceries' });
  });

  it('converges to the same state on both devices after an offline edit conflict, regardless of sync order', async () => {
    const deviceA = new BudgetDB('test-2dev-a-2');
    const deviceB = new BudgetDB('test-2dev-b-2');

    // Both devices start from the same known entity
    const catId = crypto.randomUUID();
    await appendEvent(deviceA, 'category', catId, 'create', { id: catId, name: 'Original' });
    await sync(deviceA);
    await sync(deviceB);

    // Both edit the SAME entity while offline from each other, B strictly later in
    // wall-clock terms so its edit should win the HLC tiebreak once merged.
    await appendEvent(deviceA, 'category', catId, 'update', { id: catId, name: 'Edited by A' });
    await new Promise((r) => setTimeout(r, 5)); // ensure B's wall-clock HLC component is strictly later
    await appendEvent(deviceB, 'category', catId, 'update', { id: catId, name: 'Edited by B' });

    // A pushes+pulls first, then B — final state must be identical regardless of order
    await sync(deviceA);
    await sync(deviceB);
    await sync(deviceA); // A needs a second pass to pick up B's event

    const finalA = await deviceA.categories.get(catId);
    const finalB = await deviceB.categories.get(catId);
    expect(finalA).toEqual(finalB);
    expect(finalA?.name).toBe('Edited by B');
  });

  it('propagates a delete from one device to the other', async () => {
    const deviceA = new BudgetDB('test-2dev-a-3');
    const deviceB = new BudgetDB('test-2dev-b-3');

    const catId = crypto.randomUUID();
    await appendEvent(deviceA, 'category', catId, 'create', { id: catId, name: 'Temp' });
    await sync(deviceA);
    await sync(deviceB);
    expect(await deviceB.categories.get(catId)).toBeDefined();

    await appendEvent(deviceA, 'category', catId, 'delete', {});
    await sync(deviceA);
    await sync(deviceB);

    expect(await deviceB.categories.get(catId)).toBeUndefined();
  });

  it('never double-counts a device pulling its own previously-pushed events', async () => {
    const deviceA = new BudgetDB('test-2dev-a-4');
    const catId = crypto.randomUUID();
    await appendEvent(deviceA, 'category', catId, 'create', { id: catId, name: 'Solo' });
    await sync(deviceA);
    await sync(deviceA); // pulling its own event back should be a no-op

    expect(await deviceA.events.where('entityId').equals(catId).count()).toBe(1);
  });
});
