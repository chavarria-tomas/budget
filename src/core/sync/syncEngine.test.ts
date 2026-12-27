import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from '../events/append';
import {
  connectNew,
  connectExisting,
  disconnect,
  syncNow,
  loadConnectionState,
  getSyncStatus,
  _resetSyncStatusForTests,
} from './syncEngine';
import * as googleAuth from './googleAuth';
import * as sheetsClient from './sheetsClient';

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
});

describe('connectExisting', () => {
  it('fetches the title to validate access, then connects', async () => {
    await connectExisting(db, 'sheet-existing');
    expect(sheetsClient.getSpreadsheetTitle).toHaveBeenCalledWith('token-abc', 'sheet-existing');
    expect(getSyncStatus()).toMatchObject({ connected: true, spreadsheetId: 'sheet-existing', spreadsheetTitle: 'Existing Sheet' });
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
