import { useState } from 'react';
import { db } from '../../core/db';
import { useSyncStatus } from '../../core/sync/useSyncStatus';
import { connectNew, connectExisting, disconnect, syncNow, backupNow } from '../../core/sync/syncEngine';
import { getAccessToken } from '../../core/sync/googleAuth';
import { pickSpreadsheet, pickFolder, type PickedFolder } from '../../core/sync/googlePicker';
import { runCompaction } from '../../core/compaction/compactionEngine';

function formatTimestamp(ms: number | null): string {
  if (ms === null) return 'never';
  return new Date(ms).toLocaleString();
}

export default function SyncSettings() {
  const status = useSyncStatus();
  const [connecting, setConnecting] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [compactionMessage, setCompactionMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [destinationFolder, setDestinationFolder] = useState<PickedFolder | null>(null);

  async function handleConnectNew() {
    setConnecting(true);
    setError(null);
    try {
      await connectNew(db, undefined, destinationFolder?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect');
    } finally {
      setConnecting(false);
    }
  }

  // Only meaningful the first time ever: it's where the shared "Budget App" folder
  // itself gets created, not a per-file destination — once that folder exists, this
  // choice no longer has anything to do.
  async function handleChooseFolder() {
    setError(null);
    try {
      const token = await getAccessToken({ interactive: true });
      const folder = await pickFolder(token);
      if (folder) setDestinationFolder(folder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to choose a folder');
    }
  }

  // Picking the file through Google's own UI is what grants this app drive.file-level
  // access to it — pasting a raw spreadsheet ID can no longer work now that the broad
  // `spreadsheets` scope is gone.
  async function handleConnectExisting() {
    setConnecting(true);
    setError(null);
    try {
      const token = await getAccessToken({ interactive: true });
      const fileId = await pickSpreadsheet(token);
      if (fileId) {
        await connectExisting(db, fileId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect');
    } finally {
      setConnecting(false);
    }
  }

  async function handleCompactNow() {
    if (!status.spreadsheetId) return;
    setCompacting(true);
    setCompactionMessage(null);
    setError(null);
    try {
      const token = await getAccessToken({ interactive: false });
      const result = await runCompaction(db, token, status.spreadsheetId);
      setCompactionMessage(
        result
          ? `Archived ${result.archivedCount} event(s) to ${result.archiveTabName}; ${result.snapshotEvents.length} entities carried forward as a compact snapshot.`
          : 'Nothing is old enough to archive yet (events less than ~2 years old stay in the main Events tab).',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compaction failed');
    } finally {
      setCompacting(false);
    }
  }

  return (
    <div>
      <h2>Google Sheets sync</h2>

      {!status.connected && (
        <div className="field-row">
          <button type="button" onClick={handleConnectNew} disabled={connecting}>
            Create a new Budget spreadsheet
          </button>
          <button type="button" onClick={() => void handleConnectExisting()} disabled={connecting}>
            Connect to an existing spreadsheet
          </button>
        </div>
      )}
      {!status.connected && (
        <div className="field-row">
          <button type="button" onClick={() => void handleChooseFolder()} disabled={connecting}>
            {destinationFolder ? `Location: ${destinationFolder.name}` : 'Choose a folder location…'}
          </button>
          {destinationFolder && (
            <button type="button" onClick={() => setDestinationFolder(null)}>
              Use Drive's top level instead
            </button>
          )}
        </div>
      )}
      {!status.connected && (
        <p className="hint">
          A new spreadsheet (and any weekly backups) lands in a "Budget App" folder in your Drive
          {destinationFolder ? (
            <>
              , inside <strong>{destinationFolder.name}</strong>
            </>
          ) : (
            ", at the top level unless you choose a different location above"
          )}
          . Only matters the very first time — once that folder exists, it stays put.
        </p>
      )}

      {status.connected && (
        <div>
          <p>
            Connected to <strong>{status.spreadsheetTitle}</strong>
            {status.syncing && <span className="badge">syncing…</span>}
            {status.pendingCount > 0 && <span className="badge badge-warn">{status.pendingCount} pending</span>}
          </p>
          <p className="hint">Last synced: {formatTimestamp(status.lastSyncedAt)}</p>

          {status.needsReconnect && (
            <p className="form-error">
              Sync needs you to reconnect.{' '}
              <button type="button" onClick={() => void syncNow(db, { interactive: true })}>
                Reconnect
              </button>
            </p>
          )}

          <div className="field-row">
            <button type="button" onClick={() => void syncNow(db, { interactive: false })} disabled={status.syncing}>
              Sync now
            </button>
            <button type="button" onClick={() => void disconnect(db)}>
              Disconnect
            </button>
          </div>

          <div className="field-row">
            <button type="button" onClick={() => void handleCompactNow()} disabled={compacting}>
              Compact old history
            </button>
            <span className="hint">
              Moves events older than ~2 years into a yearly archive tab to keep sync fast — safe to run anytime, and
              a no-op if there's nothing old enough yet.
            </span>
          </div>
          {compactionMessage && <p className="hint">{compactionMessage}</p>}

          <div className="field-row">
            <button type="button" onClick={() => void backupNow(db)} disabled={status.backingUp}>
              {status.backingUp ? 'Backing up…' : 'Back up now'}
            </button>
            <span className="hint">
              Weekly rolling backup: {status.backupCount} of 4 copies kept, as separate spreadsheet files in Drive.
              Last backup: {formatTimestamp(status.lastBackupAt)}.
            </span>
          </div>
        </div>
      )}

      {error && <p className="form-error">{error}</p>}

      <details className="disclosure-note">
        <summary>About your data & privacy</summary>
        <p className="hint">
          Your full transaction history — payees, notes, amounts — is stored as plain, unencrypted text in the
          connected spreadsheet and in any backups (a "Budget App" folder in your Drive). Deleting something in the
          app doesn't retroactively scrub it from there — it can still exist in the spreadsheet's Archive tab(s) or
          in an already-taken backup. Anyone with access to that spreadsheet or Drive folder can read it.
        </p>
      </details>
    </div>
  );
}
