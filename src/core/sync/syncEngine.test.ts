import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from '../events/append';
import {
  connectNew,
  connectExisting,
  disconnect,
  syncNow,
  backupNow,
  loadConnectionState,
  getSyncStatus,
  _resetSyncStatusForTests,
} from './syncEngine';
import * as googleAuth from './googleAuth';
import * as sheetsClient from './sheetsClient';
import * as driveClient from './driveClient';
import * as backupEngine from '../backup/backupEngine';

vi.mock('./googleAuth', () => ({
  getAccessToken: vi.fn(),
  clearToken: vi.fn(),
  AuthError: class AuthError extends Error {},
}));
vi.mock('./sheetsClient', () => ({
  createSpreadsheet: vi.fn(),
  getSpreadsheetTitle: vi.fn(),
  appendValues: vi.fn(),
  getValues: vi.fn(),
}));
vi.mock('./driveClient', () => ({
  moveIntoAppFolder: vi.fn(),
}));
vi.mock('../backup/backupEngine', () => ({
  shouldRunWeeklyBackup: vi.fn(),
  runWeeklyBackup: vi.fn(),
  listBackups: vi.fn(),
}));

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-syncengine-${dbCounter++}`);
  _resetSyncStatusForTests();
  vi.mocked(googleAuth.getAccessToken).mockReset().mockResolvedValue('token-abc');
  vi.mocked(sheetsClient.createSpreadsheet).mockReset().mockResolvedValue('sheet-new');
  vi.mocked(sheetsClient.getSpreadsheetTitle).mockReset().mockResolvedValue('Existing Sheet');
  vi.mocked(sheetsClient.appendValues).mockReset().mockResolvedValue(undefined);
  vi.mocked(sheetsClient.getValues).mockReset().mockResolvedValue([]);
  vi.mocked(driveClient.moveIntoAppFolder).mockReset().mockResolvedValue(undefined);
  vi.mocked(backupEngine.shouldRunWeeklyBackup).mockReset().mockResolvedValue(false);
  vi.mocked(backupEngine.runWeeklyBackup)
    .mockReset()
    .mockResolvedValue({ fileId: 'backup-1', sheetsCopied: [], deletedFileIds: [], failedDeletions: [] });
  vi.mocked(backupEngine.listBackups).mockReset().mockResolvedValue([]);
});

describe('connectNew', () => {
  it('creates a spreadsheet, persists the id, and marks connected', async () => {
    await connectNew(db, 'My Budget');
    const status = getSyncStatus();
    expect(status.connected).toBe(true);
    expect(status.spreadsheetId).toBe('sheet-new');
    expect(status.spreadsheetTitle).toBe('My Budget');
    expect((await db.meta.get('sheetsSpreadsheetId'))?.value).toBe('sheet-new');
  });

  it('leaves status disconnected and records the error if auth fails', async () => {
    vi.mocked(googleAuth.getAccessToken).mockRejectedValue(new Error('popup blocked'));
    await expect(connectNew(db)).rejects.toThrow('popup blocked');
    expect(getSyncStatus().connected).toBe(false);
    expect(getSyncStatus().lastError).toBe('popup blocked');
  });

  it('moves the new spreadsheet into the shared app folder, passing through a chosen parent folder', async () => {
    await connectNew(db, 'My Budget', 'folder-chosen');
    expect(driveClient.moveIntoAppFolder).toHaveBeenCalledWith('token-abc', 'sheet-new', 'folder-chosen');
  });

  it('still connects successfully even if moving into the app folder fails', async () => {
    vi.mocked(driveClient.moveIntoAppFolder).mockRejectedValue(new Error('drive hiccup'));
    await connectNew(db, 'My Budget');
    expect(getSyncStatus().connected).toBe(true);
  });
});

describe('connectExisting', () => {
  it('fetches the title to validate access, then connects', async () => {
    await connectExisting(db, 'sheet-existing');
    expect(sheetsClient.getSpreadsheetTitle).toHaveBeenCalledWith('token-abc', 'sheet-existing');
    expect(getSyncStatus()).toMatchObject({ connected: true, spreadsheetId: 'sheet-existing', spreadsheetTitle: 'Existing Sheet' });
  });
});

describe('switching to a different spreadsheet than the one last pushed to', () => {
  async function seedAlreadySyncedTransaction(): Promise<string> {
    const txId = crypto.randomUUID();
    await appendEvent(db, 'transaction', txId, 'create', { id: txId });
    await db.events.toCollection().modify({ synced: 1 });
    return txId;
  }

  // Column 6 of an events-row (see EVENTS_HEADER in eventsSheetFormat.ts) is entityId —
  // the transaction's own id, as opposed to column 0, the event's own (unrelated) id.
  function pushedEntityIds(): string[] {
    return vi
      .mocked(sheetsClient.appendValues)
      .mock.calls.flatMap(([, , , rows]) => (rows as unknown[][]).map((row) => row[6] as string));
  }

  it('re-pushes every event once connected to a genuinely different spreadsheet', async () => {
    await connectExisting(db, 'sheet-a');
    const txId = await seedAlreadySyncedTransaction();

    vi.mocked(sheetsClient.appendValues).mockClear();
    await disconnect(db);
    await connectExisting(db, 'sheet-b');

    expect(pushedEntityIds()).toContain(txId);
  });

  it('does not re-push already-synced events when reconnecting to the same spreadsheet after a disconnect', async () => {
    await connectExisting(db, 'sheet-a');
    await seedAlreadySyncedTransaction();

    vi.mocked(sheetsClient.appendValues).mockClear();
    await disconnect(db);
    await connectExisting(db, 'sheet-a');

    expect(sheetsClient.appendValues).not.toHaveBeenCalled();
  });

  it('leaves already-synced events alone on this device\'s very first-ever connection', async () => {
    const txId = await seedAlreadySyncedTransaction();

    await connectExisting(db, 'sheet-a');

    expect(pushedEntityIds()).not.toContain(txId);
  });
});

describe('disconnect', () => {
  it('clears local connection state and the cached token', async () => {
    await connectNew(db);
    await disconnect(db);
    expect(getSyncStatus().connected).toBe(false);
    expect(await db.meta.get('sheetsSpreadsheetId')).toBeUndefined();
    expect(googleAuth.clearToken).toHaveBeenCalled();
  });
});

describe('syncNow', () => {
  it('is a no-op when not connected', async () => {
    await syncNow(db, { interactive: false });
    expect(googleAuth.getAccessToken).not.toHaveBeenCalled();
  });

  it('pushes pending events and updates lastSyncedAt on success', async () => {
    await connectNew(db);
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' });

    await syncNow(db, { interactive: false });
    expect(getSyncStatus().lastSyncedAt).not.toBeNull();
    expect(getSyncStatus().pendingCount).toBe(0);
  });

  it('sets needsReconnect when sync fails due to an auth error', async () => {
    await connectNew(db);
    vi.mocked(googleAuth.getAccessToken).mockRejectedValue(new googleAuth.AuthError('expired'));

    await syncNow(db, { interactive: false });
    const status = getSyncStatus();
    expect(status.needsReconnect).toBe(true);
    expect(status.lastError).toBe('expired');
  });

  it('does not set needsReconnect for a non-auth (e.g. network) failure', async () => {
    await connectNew(db);
    vi.mocked(sheetsClient.appendValues).mockRejectedValue(new Error('network down'));
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' });

    await syncNow(db, { interactive: false });
    expect(getSyncStatus().needsReconnect).toBe(false);
    expect(getSyncStatus().lastError).toBe('network down');
  });

  it('runs a weekly backup when due and updates backupCount', async () => {
    await connectNew(db);
    vi.mocked(backupEngine.shouldRunWeeklyBackup).mockResolvedValue(true);
    vi.mocked(backupEngine.listBackups).mockResolvedValue([{ fileId: 'backup-1', createdAt: Date.now() }]);

    await syncNow(db, { interactive: false });
    expect(backupEngine.runWeeklyBackup).toHaveBeenCalledWith(db, 'token-abc', 'sheet-new');
    expect(getSyncStatus().backupCount).toBe(1);
  });

  it('skips the backup when not due yet', async () => {
    await connectNew(db);
    vi.mocked(backupEngine.shouldRunWeeklyBackup).mockResolvedValue(false);
    vi.mocked(backupEngine.runWeeklyBackup).mockClear();

    await syncNow(db, { interactive: false });
    expect(backupEngine.runWeeklyBackup).not.toHaveBeenCalled();
  });

  it('does not fail the whole sync when the backup step throws', async () => {
    await connectNew(db);
    vi.mocked(backupEngine.shouldRunWeeklyBackup).mockResolvedValue(true);
    vi.mocked(backupEngine.runWeeklyBackup).mockRejectedValue(new Error('drive down'));

    await syncNow(db, { interactive: false });
    expect(getSyncStatus().lastError).toBeNull();
    expect(getSyncStatus().lastSyncedAt).not.toBeNull();
  });
});

describe('backupNow', () => {
  it('runs a backup immediately regardless of the weekly timing gate', async () => {
    await connectNew(db);
    vi.mocked(backupEngine.shouldRunWeeklyBackup).mockResolvedValue(false);
    vi.mocked(backupEngine.listBackups).mockResolvedValue([{ fileId: 'backup-1', createdAt: Date.now() }]);

    await backupNow(db);
    expect(backupEngine.runWeeklyBackup).toHaveBeenCalledWith(db, 'token-abc', 'sheet-new');
    expect(getSyncStatus().backupCount).toBe(1);
    expect(getSyncStatus().backingUp).toBe(false);
  });

  it('records a failure without throwing', async () => {
    await connectNew(db);
    vi.mocked(backupEngine.runWeeklyBackup).mockRejectedValue(new Error('drive down'));

    await backupNow(db);
    expect(getSyncStatus().lastError).toBe('drive down');
    expect(getSyncStatus().backingUp).toBe(false);
  });

  it('is a no-op when not connected', async () => {
    await backupNow(db);
    expect(backupEngine.runWeeklyBackup).not.toHaveBeenCalled();
  });
});

describe('loadConnectionState', () => {
  it('restores a previously-connected spreadsheet without making any network call', async () => {
    await connectNew(db);
    _resetSyncStatusForTests();

    await loadConnectionState(db);
    expect(getSyncStatus()).toMatchObject({ connected: true, spreadsheetId: 'sheet-new' });
    expect(sheetsClient.createSpreadsheet).toHaveBeenCalledTimes(1); // only from connectNew, not loadConnectionState
  });

  it('reports disconnected when nothing has ever been connected', async () => {
    await loadConnectionState(db);
    expect(getSyncStatus().connected).toBe(false);
  });
});
