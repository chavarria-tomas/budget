import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { pullNewEvents, listRemoteEventIds } from './pullEngine';
import * as sheetsClient from './sheetsClient';
import { eventToRow } from './eventsSheetFormat';
import type { Event } from '../events/types';

vi.mock('./sheetsClient', () => ({
  getValues: vi.fn(),
}));

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-pull-${dbCounter++}`);
  vi.mocked(sheetsClient.getValues).mockReset();
});

function categoryEvent(id: string, wallTime: number, name: string): Event {
  return {
    id,
    deviceId: 'device-b',
    hlc: { wallTime, logical: 0, deviceId: 'device-b' },
    createdAt: wallTime,
    entityType: 'category',
    entityId: `cat-${id}`,
    op: 'create',
    payload: { id: `cat-${id}`, name },
    schemaVersion: 1,
    synced: 1,
  };
}

describe('pullNewEvents', () => {
  it('pulls new rows, stores them, and materializes the touched entity', async () => {
    const event = categoryEvent('evt-1', 100, 'Groceries');
    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(event).map(String)]);

    const pulled = await pullNewEvents(db, 'token', 'sheet-1');
    expect(pulled).toBe(1);
    expect(await db.events.get('evt-1')).toMatchObject({ id: 'evt-1' });
    expect(await db.categories.get('cat-evt-1')).toEqual({ id: 'cat-evt-1', name: 'Groceries' });
  });

  it('advances the cursor so a second pull only asks for rows past what was already fetched', async () => {
    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(categoryEvent('evt-1', 100, 'A')).map(String)]);
    await pullNewEvents(db, 'token', 'sheet-1');

    vi.mocked(sheetsClient.getValues).mockResolvedValue([]);
    await pullNewEvents(db, 'token', 'sheet-1');

    const rangeArg = vi.mocked(sheetsClient.getValues).mock.calls[1][2] as string;
    expect(rangeArg).toBe('Events!A3:J'); // header(1) + 1 pulled row => next read starts at row 3
  });

  it('dedupes rows that are already stored locally (e.g. this device pushed them itself)', async () => {
    const event = categoryEvent('evt-1', 100, 'Groceries');
    await db.events.add(event);

    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(event).map(String)]);
    const pulled = await pullNewEvents(db, 'token', 'sheet-1');
    expect(pulled).toBe(0);
    expect(await db.events.count()).toBe(1);
  });

  it('skips a malformed row without failing the whole pull', async () => {
    const good = categoryEvent('evt-1', 100, 'Groceries');
    const malformedRow = ['', '', '', '', '', '', '', '', '', ''];
    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(good).map(String), malformedRow]);

    const pulled = await pullNewEvents(db, 'token', 'sheet-1');
    expect(pulled).toBe(1);
  });

  it('returns 0 and leaves the cursor untouched when there is nothing new', async () => {
    vi.mocked(sheetsClient.getValues).mockResolvedValue([]);
    const pulled = await pullNewEvents(db, 'token', 'sheet-1');
    expect(pulled).toBe(0);
    expect(await db.meta.get('sheetsRowCursor')).toBeUndefined();
  });
});

describe('listRemoteEventIds', () => {
  it('reads only the id column, from row 2 onward', async () => {
    vi.mocked(sheetsClient.getValues).mockResolvedValue([['evt-1'], ['evt-2']]);
    const ids = await listRemoteEventIds('token', 'sheet-1');
    expect(ids).toEqual(new Set(['evt-1', 'evt-2']));
    expect(sheetsClient.getValues).toHaveBeenCalledWith('token', 'sheet-1', 'Events!A2:A');
  });

  it('returns an empty set for a blank spreadsheet', async () => {
    vi.mocked(sheetsClient.getValues).mockResolvedValue([]);
    await expect(listRemoteEventIds('token', 'sheet-1')).resolves.toEqual(new Set());
  });

  it('ignores a row with a blank id cell', async () => {
    vi.mocked(sheetsClient.getValues).mockResolvedValue([['evt-1'], ['']]);
    await expect(listRemoteEventIds('token', 'sheet-1')).resolves.toEqual(new Set(['evt-1']));
  });
});
