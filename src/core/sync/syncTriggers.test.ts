import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { BudgetDB } from '../db/schema';
import { startSyncTriggers } from './syncTriggers';
import * as syncEngine from './syncEngine';

vi.mock('./syncEngine', () => ({
  getSyncStatus: vi.fn(),
  loadConnectionState: vi.fn().mockResolvedValue(undefined),
  syncNow: vi.fn().mockResolvedValue(undefined),
}));

const db = {} as BudgetDB;

// This test runs in a Node (non-DOM) environment, so `window`/`document` are faked
// with real EventTargets rather than pulling in a jsdom dependency — syncTriggers only
// needs addEventListener/removeEventListener/dispatchEvent and a mutable visibilityState.
let fakeWindow: EventTarget;
let fakeDocument: EventTarget & { visibilityState: 'visible' | 'hidden' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(syncEngine.loadConnectionState).mockReset().mockResolvedValue(undefined);
  vi.mocked(syncEngine.syncNow).mockReset().mockResolvedValue(undefined);
  vi.mocked(syncEngine.getSyncStatus)
    .mockReset()
    .mockReturnValue({
      connected: true,
      spreadsheetId: 'sheet',
      spreadsheetTitle: 'Budget',
      syncing: false,
      lastSyncedAt: null,
      lastError: null,
      pendingCount: 0,
      needsReconnect: false,
      lastBackupAt: null,
      backupCount: 0,
      backingUp: false,
    });

  fakeWindow = new EventTarget();
  fakeDocument = Object.assign(new EventTarget(), { visibilityState: 'visible' as const });
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', fakeDocument);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('startSyncTriggers', () => {
  it('syncs on the periodic interval while healthy', async () => {
    const stop = startSyncTriggers(db);
    await vi.runOnlyPendingTimersAsync(); // flush the initial loadConnectionState().then(...)
    vi.mocked(syncEngine.syncNow).mockClear();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(syncEngine.syncNow).toHaveBeenCalledTimes(1);

    stop();
  });

  it('stops auto-retrying once needsReconnect is set, instead of looping forever', async () => {
    const stop = startSyncTriggers(db);
    await vi.runOnlyPendingTimersAsync();
    vi.mocked(syncEngine.syncNow).mockClear();

    vi.mocked(syncEngine.getSyncStatus).mockReturnValue({
      connected: true,
      spreadsheetId: 'sheet',
      spreadsheetTitle: 'Budget',
      syncing: false,
      lastSyncedAt: null,
      lastError: 'expired',
      pendingCount: 0,
      needsReconnect: true,
      lastBackupAt: null,
      backupCount: 0,
      backingUp: false,
    });

    // Simulate the exact loop from the bug report: repeatedly regaining focus and the
    // periodic interval firing — none of this should call syncNow again while stuck
    // needing reconnect, which is what previously produced an endless re-auth prompt.
    fakeDocument.dispatchEvent(new Event('visibilitychange'));
    fakeWindow.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(180_000);

    expect(syncEngine.syncNow).not.toHaveBeenCalled();

    stop();
  });

  it('cleans up listeners and the interval on the returned stop function', async () => {
    const stop = startSyncTriggers(db);
    await vi.runOnlyPendingTimersAsync();
    stop();
    vi.mocked(syncEngine.syncNow).mockClear();

    fakeWindow.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(120_000);

    expect(syncEngine.syncNow).not.toHaveBeenCalled();
  });
});
