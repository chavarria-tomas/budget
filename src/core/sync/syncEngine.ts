import type { BudgetDB } from '../db/schema';
import { getAccessToken, clearToken, revokeToken, AuthError } from './googleAuth';
import { createSpreadsheet, getSpreadsheetTitle, ensureSheetExists, ensureEventsHeader } from './sheetsClient';
import { moveIntoAppFolder } from './driveClient';
import { pushPendingEvents, countPendingEvents } from './pushEngine';
import { pullNewEvents, listRemoteEventIds } from './pullEngine';
import { regenerateOverview } from './overviewSheet';
import { shouldRunWeeklyBackup, runWeeklyBackup, listBackups } from '../backup/backupEngine';

export interface SyncStatus {
  connected: boolean;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
  pendingCount: number;
  needsReconnect: boolean; // silent auth failed — only an explicit user click can recover this
  lastBackupAt: number | null;
  backupCount: number;
  backingUp: boolean;
}

const SPREADSHEET_ID_KEY = 'sheetsSpreadsheetId';
const SPREADSHEET_TITLE_KEY = 'sheetsSpreadsheetTitle';
const CURSOR_KEY = 'sheetsRowCursor';

let status: SyncStatus = {
  connected: false,
  spreadsheetId: null,
  spreadsheetTitle: null,
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
  pendingCount: 0,
  needsReconnect: false,
  lastBackupAt: null,
  backupCount: 0,
  backingUp: false,
};

const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  for (const listener of listeners) listener();
}

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSyncStatus(callback: () => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

/** Exposed for tests — resets the module-level status singleton between cases. */
export function _resetSyncStatusForTests(): void {
  status = {
    connected: false,
    spreadsheetId: null,
    spreadsheetTitle: null,
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    pendingCount: 0,
    needsReconnect: false,
    lastBackupAt: null,
    backupCount: 0,
    backingUp: false,
  };
}

export async function refreshPendingCount(db: BudgetDB): Promise<void> {
  setStatus({ pendingCount: await countPendingEvents(db) });
}

async function refreshBackupStatus(db: BudgetDB): Promise<void> {
  const [backups, lastBackupRecord] = await Promise.all([listBackups(db), db.meta.get('lastBackupAt')]);
  setStatus({ backupCount: backups.length, lastBackupAt: (lastBackupRecord?.value as number | undefined) ?? null });
}

/** Call once at app startup — restores connection state from local storage without touching the network. */
export async function loadConnectionState(db: BudgetDB): Promise<void> {
  const [idRecord, titleRecord, pendingCount] = await Promise.all([
    db.meta.get(SPREADSHEET_ID_KEY),
    db.meta.get(SPREADSHEET_TITLE_KEY),
    countPendingEvents(db),
  ]);
  const spreadsheetId = (idRecord?.value as string | undefined) ?? null;
  setStatus({
    connected: spreadsheetId !== null,
    spreadsheetId,
    spreadsheetTitle: (titleRecord?.value as string | undefined) ?? null,
    pendingCount,
  });
  await refreshBackupStatus(db);
}

/**
 * `synced: 1` on an event only ever meant "this device has pushed it somewhere" — it
 * was never scoped to a particular spreadsheet, and trying to track "which spreadsheet
 * did I last push to" as separate local bookkeeping has its own bootstrapping problem:
 * a device that already had synced events before that bookkeeping itself existed (i.e.
 * every real device, the first time it connects after this fix ships) looks identical
 * to a device that's never pushed anywhere. Either way, trusting local flags here risks
 * silently leaving the new spreadsheet missing this device's history forever, even
 * though the app's own local view of that data stays completely unaffected (it's read
 * from the local database, never the spreadsheet) — which is exactly why the app kept
 * showing old transactions while a freshly connected spreadsheet never received them.
 *
 * So instead of trusting local state, this reconciles against the spreadsheet's actual
 * contents: any local event whose id isn't already sitting in its Events tab gets
 * marked unsynced (so the push below backfills it), and any event that IS already
 * there gets marked synced (so reconnecting to the same spreadsheet after a disconnect
 * doesn't re-push — and therefore duplicate — rows it already has).
 */
async function finishConnecting(db: BudgetDB, token: string, spreadsheetId: string, title: string): Promise<void> {
  // connectNew's spreadsheet always has these already; connectExisting's might be a
  // plain blank sheet someone picked that was never touched by this app, where
  // reading/writing a range on a tab that doesn't exist yet would otherwise 400 — for
  // Overview that 400 is silently swallowed by syncNow's best-effort try/catch below,
  // so without this the tab would just never appear, with nothing telling the user
  // why. A first push with no header row already in place would also silently
  // corrupt row 1's "row 2 onward is real data" assumption every pull depends on.
  await ensureSheetExists(token, spreadsheetId, 'Events');
  await ensureSheetExists(token, spreadsheetId, 'Overview');
  await ensureEventsHeader(token, spreadsheetId);
  const remoteIds = await listRemoteEventIds(token, spreadsheetId);
  await db.events.toCollection().modify((event) => {
    event.synced = remoteIds.has(event.id) ? 1 : 0;
  });
  await db.meta.bulkPut([
    { key: SPREADSHEET_ID_KEY, value: spreadsheetId },
    { key: SPREADSHEET_TITLE_KEY, value: title },
  ]);
  setStatus({ connected: true, spreadsheetId, spreadsheetTitle: title, syncing: false, needsReconnect: false });
  await syncNow(db, { interactive: false });
  // syncNow only regenerates Overview when its own push/pull actually changed
  // something — reconnecting to a spreadsheet that already exactly matches local data
  // (pushed 0, pulled 0) would otherwise leave a freshly-created, still-empty Overview
  // tab empty forever. Always regenerate once here, unconditionally, right after
  // connecting.
  try {
    await regenerateOverview(db, token, spreadsheetId);
  } catch {
    // intentionally ignored — same best-effort treatment as syncNow's own attempt
  }
}

/**
 * Creates a brand-new spreadsheet — the first device to set up sync. Must be called
 * from a click handler (interactive OAuth). `parentFolderId`, if given, only matters
 * the first time ever: where the shared "Budget App" folder gets created, if it
 * doesn't already exist.
 */
export async function connectNew(db: BudgetDB, title = 'Budget', parentFolderId?: string): Promise<void> {
  setStatus({ syncing: true, lastError: null });
  try {
    const token = await getAccessToken({ interactive: true });
    const spreadsheetId = await createSpreadsheet(token, title);
    try {
      await moveIntoAppFolder(token, spreadsheetId, parentFolderId);
    } catch {
      // intentionally ignored — organization is a nicety; the spreadsheet still
      // works fine sitting at Drive root if this fails.
    }
    await finishConnecting(db, token, spreadsheetId, title);
  } catch (err) {
    setStatus({ syncing: false, lastError: err instanceof Error ? err.message : 'Failed to connect' });
    throw err;
  }
}

/** Connects to a spreadsheet created by a different device — the title fetch doubles as an access check. Must be called from a click handler. */
export async function connectExisting(db: BudgetDB, spreadsheetId: string): Promise<void> {
  setStatus({ syncing: true, lastError: null });
  try {
    const token = await getAccessToken({ interactive: true });
    const title = await getSpreadsheetTitle(token, spreadsheetId);
    await finishConnecting(db, token, spreadsheetId, title);
  } catch (err) {
    setStatus({ syncing: false, lastError: err instanceof Error ? err.message : 'Failed to connect' });
    throw err;
  }
}

export async function disconnect(db: BudgetDB): Promise<void> {
  await db.meta.bulkDelete([SPREADSHEET_ID_KEY, SPREADSHEET_TITLE_KEY, CURSOR_KEY]);
  // Revoked with Google itself before being forgotten locally — otherwise the
  // drive.file grant stays listed as active on the user's Google Account indefinitely.
  await revokeToken();
  clearToken();
  setStatus({
    connected: false,
    spreadsheetId: null,
    spreadsheetTitle: null,
    lastSyncedAt: null,
    lastError: null,
    needsReconnect: false,
    lastBackupAt: null,
    backupCount: 0,
  });
}

/**
 * Pushes then pulls. Never throws — failures land in `status.lastError`/`needsReconnect`
 * so background triggers can call this freely without a try/catch at every call site.
 * `interactive: true` may pop a consent window, so only ever pass it from a real click.
 */
export async function syncNow(db: BudgetDB, opts: { interactive: boolean }): Promise<void> {
  if (!status.spreadsheetId || status.syncing) return;
  setStatus({ syncing: true, lastError: null });
  try {
    const token = await getAccessToken(opts);
    const pushed = await pushPendingEvents(db, token, status.spreadsheetId);
    const pulled = await pullNewEvents(db, token, status.spreadsheetId);

    // Best-effort and skipped when nothing changed — a failure here shouldn't mark
    // the whole sync as failed, since the Overview tab is a convenience view only,
    // never read back by the app.
    if (pushed + pulled > 0) {
      try {
        await regenerateOverview(db, token, status.spreadsheetId);
      } catch {
        // intentionally ignored
      }
    }

    // Also best-effort and time-gated rather than change-gated — a failed backup
    // attempt should never mark the whole sync as failed, and runs at most weekly.
    if (await shouldRunWeeklyBackup(db)) {
      try {
        await runWeeklyBackup(db, token, status.spreadsheetId);
        await refreshBackupStatus(db);
      } catch {
        // intentionally ignored
      }
    }

    setStatus({ syncing: false, lastSyncedAt: Date.now(), pendingCount: await countPendingEvents(db), needsReconnect: false });
  } catch (err) {
    setStatus({
      syncing: false,
      pendingCount: await countPendingEvents(db),
      lastError: err instanceof Error ? err.message : 'Sync failed',
      needsReconnect: err instanceof AuthError,
    });
  }
}

/**
 * Manual "back up now" trigger — ignores the weekly timing gate. Must be called from
 * a real click handler (interactive OAuth). Never throws; failures land in `lastError`.
 */
export async function backupNow(db: BudgetDB): Promise<void> {
  if (!status.spreadsheetId || status.backingUp) return;
  setStatus({ backingUp: true, lastError: null });
  try {
    const token = await getAccessToken({ interactive: true });
    await runWeeklyBackup(db, token, status.spreadsheetId);
    await refreshBackupStatus(db);
    setStatus({ backingUp: false, needsReconnect: false });
  } catch (err) {
    setStatus({
      backingUp: false,
      lastError: err instanceof Error ? err.message : 'Backup failed',
      needsReconnect: err instanceof AuthError,
    });
  }
}
