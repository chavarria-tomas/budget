import { describe, expect, it, vi, beforeEach } from 'vitest';
import { compactEvents, buildSnapshotEvents } from './archiveJob';
import { eventToRow } from '../sync/eventsSheetFormat';
import * as sheetsClient from '../sync/sheetsClient';
import type { Event } from '../events/types';

vi.mock('../sync/sheetsClient', () => ({
  getValues: vi.fn(),
  appendValues: vi.fn(),
  updateValues: vi.fn(),
  clearValues: vi.fn(),
  ensureSheetExists: vi.fn(),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-06-15T00:00:00Z').getTime();
const OLD_TIME = NOW - 3 * 365 * DAY_MS; // ~3 years ago
const RECENT_TIME = NOW - 30 * DAY_MS; // ~1 month ago

function event(overrides: Partial<Event> & { id: string; entityId: string; hlc: Event['hlc'] }): Event {
  return {
    deviceId: 'device-a',
    createdAt: overrides.hlc.wallTime,
    entityType: 'category',
    op: 'create',
    payload: { id: overrides.entityId, name: 'x' },
    schemaVersion: 1,
    synced: 1,
    ...overrides,
  };
}

describe('buildSnapshotEvents', () => {
  it('collapses multiple events for one entity into a single snapshot at the given cutoff', () => {
    const cat = 'cat-1';
    const events = [
      event({ id: 'e1', entityId: cat, hlc: { wallTime: 100, logical: 0, deviceId: 'a' }, payload: { id: cat, name: 'First' } }),
      event({ id: 'e2', entityId: cat, hlc: { wallTime: 200, logical: 0, deviceId: 'a' }, op: 'update', payload: { id: cat, name: 'Latest' } }),
    ];
    const snapshots = buildSnapshotEvents(events, 9999);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].payload).toEqual({ id: cat, name: 'Latest' });
    expect(snapshots[0].hlc).toEqual({ wallTime: 9999, logical: 0, deviceId: 'system-compaction' });
    expect(snapshots[0].op).toBe('create');
  });

  it('drops an entity entirely if its latest pre-cutoff state was a delete', () => {
    const events = [
      event({ id: 'e1', entityId: 'cat-1', hlc: { wallTime: 100, logical: 0, deviceId: 'a' } }),
      event({ id: 'e2', entityId: 'cat-1', hlc: { wallTime: 200, logical: 0, deviceId: 'a' }, op: 'delete', payload: {} }),
    ];
    expect(buildSnapshotEvents(events, 9999)).toHaveLength(0);
  });

  it('produces one snapshot per distinct entity', () => {
    const events = [
      event({ id: 'e1', entityId: 'cat-1', hlc: { wallTime: 100, logical: 0, deviceId: 'a' } }),
      event({ id: 'e2', entityId: 'cat-2', hlc: { wallTime: 100, logical: 0, deviceId: 'a' } }),
    ];
    expect(buildSnapshotEvents(events, 9999).map((e) => e.entityId).sort()).toEqual(['cat-1', 'cat-2']);
  });
});

describe('compactEvents', () => {
  // A minimal in-memory stand-in for the archive tab — appendValues actually pushes
  // here and getValues actually reads it back, so verification sees a real write
  // (mirroring the pattern in sync/twoDeviceSync.test.ts).
  let archiveRows: string[][] = [];

  beforeEach(() => {
    archiveRows = [];
    vi.mocked(sheetsClient.ensureSheetExists).mockReset().mockResolvedValue(undefined);
    vi.mocked(sheetsClient.appendValues).mockReset().mockImplementation(async (_t, _id, range, values) => {
      if (range.startsWith('Archive')) archiveRows.push(...(values as unknown[][]).map((r) => r.map(String)));
    });
    vi.mocked(sheetsClient.updateValues).mockReset().mockResolvedValue(undefined);
    vi.mocked(sheetsClient.clearValues).mockReset().mockResolvedValue(undefined);
  });

  it('returns null when nothing is old enough to archive', async () => {
    const recent = event({ id: 'e1', entityId: 'cat-1', hlc: { wallTime: RECENT_TIME, logical: 0, deviceId: 'a' } });
    vi.mocked(sheetsClient.getValues).mockResolvedValue([eventToRow(recent).map(String)]);

    const result = await compactEvents('token', 'sheet-1', NOW);
    expect(result).toBeNull();
    expect(sheetsClient.appendValues).not.toHaveBeenCalled();
  });

  it('archives old events, writes a snapshot + hot events to the Events tab, in that order', async () => {
    const old1 = event({ id: 'old-1', entityId: 'cat-1', hlc: { wallTime: OLD_TIME, logical: 0, deviceId: 'a' } });
    const hot1 = event({ id: 'hot-1', entityId: 'cat-2', hlc: { wallTime: RECENT_TIME, logical: 0, deviceId: 'a' } });

    vi.mocked(sheetsClient.getValues).mockImplementation(async (_t, _id, range) => {
      if (range.startsWith('Events')) return [old1, hot1].map((e) => eventToRow(e).map(String));
      if (range.startsWith('Archive')) return archiveRows;
      return [];
    });

    const result = await compactEvents('token', 'sheet-1', NOW);
    expect(result).not.toBeNull();
    expect(result?.archivedCount).toBe(1);
    expect(result?.hotCount).toBe(1);
    expect(result?.snapshotEvents).toHaveLength(1);
    expect(result?.archiveTabName).toMatch(/^Archive-\d{4}$/);

    expect(sheetsClient.ensureSheetExists).toHaveBeenCalledWith('token', 'sheet-1', result?.archiveTabName);
    // Archive write must happen before the Events tab is ever cleared
    const appendOrder = vi.mocked(sheetsClient.appendValues).mock.invocationCallOrder[0];
    const clearOrder = vi.mocked(sheetsClient.clearValues).mock.invocationCallOrder[0];
    expect(appendOrder).toBeLessThan(clearOrder);

    const [, , range, values] = vi.mocked(sheetsClient.updateValues).mock.calls[0];
    expect(range).toBe('Events!A1');
    const rows = values as unknown[][];
    expect(rows[0]).toEqual(expect.arrayContaining(['id', 'entityId'])); // header present
    expect(rows).toHaveLength(1 + 1 + 1); // header + 1 snapshot + 1 hot event
  });

  it('is idempotent: does not re-append events already present in the archive tab', async () => {
    const old1 = event({ id: 'old-1', entityId: 'cat-1', hlc: { wallTime: OLD_TIME, logical: 0, deviceId: 'a' } });

    vi.mocked(sheetsClient.getValues).mockImplementation(async (_t, _id, range) => {
      if (range.startsWith('Events')) return [eventToRow(old1).map(String)];
      return [['old-1']]; // already archived
    });

    await compactEvents('token', 'sheet-1', NOW);
    expect(sheetsClient.appendValues).not.toHaveBeenCalled();
  });

  it('throws and never touches the Events tab if archive verification finds a missing row', async () => {
    const old1 = event({ id: 'old-1', entityId: 'cat-1', hlc: { wallTime: OLD_TIME, logical: 0, deviceId: 'a' } });

    vi.mocked(sheetsClient.getValues).mockImplementation(async (_t, _id, range) => {
      if (range.startsWith('Events')) return [eventToRow(old1).map(String)];
      return []; // archive write "succeeds" per the mock, but verification also reads empty — simulating a lost write
    });

    await expect(compactEvents('token', 'sheet-1', NOW)).rejects.toThrow(/verification failed/);
    expect(sheetsClient.clearValues).not.toHaveBeenCalled();
    expect(sheetsClient.updateValues).not.toHaveBeenCalled();
  });
});
