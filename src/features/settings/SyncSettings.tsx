import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { useSyncStatus } from '../../core/sync/useSyncStatus';
import { connectNew, connectExisting, disconnect, syncNow, backupNow } from '../../core/sync/syncEngine';
import { getAccessToken } from '../../core/sync/googleAuth';
import { runCompaction } from '../../core/compaction/compactionEngine';

function formatTimestamp(ms: number | null): string {
  if (ms === null) return 'never';
  return new Date(ms).toLocaleString();
}

export default function SyncSettings() {
  const status = useSyncStatus();
  const [mode, setMode] = useState<'view' | 'connect-existing'>('view');
  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [compactionMessage, setCompactionMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleConnectNew() {
    setConnecting(true);
    setError(null);
    try {
      await connectNew(db);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect');
    } finally {
      setConnecting(false);
    }
  }

  async function handleConnectExisting(e: FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setError(null);
    try {
      await connectExisting(db, spreadsheetId.trim());
      setMode('view');
      setSpreadsheetId('');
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

      {!status.connected && mode === 'view' && (
        <div className="field-row">
          <button type="button" onClick={handleConnectNew} disabled={connecting}>
            Create a new Budget spreadsheet
          </button>
          <button type="button" onClick={() => setMode('connect-existing')} disabled={connecting}>
            Connect to an existing spreadsheet
          </button>
        </div>
      )}

      {!status.connected && mode === 'connect-existing' && (
        <form onSubmit={handleConnectExisting} className="scenario-form">
          <div className="field-row">
            <label htmlFor="spreadsheet-id">Spreadsheet ID</label>
            <input
              id="spreadsheet-id"
              type="text"
              value={spreadsheetId}
              onChange={(e) => setSpreadsheetId(e.target.value)}
              placeholder="from the sheet's URL: .../d/<this part>/edit"
            />
          </div>
          <div className="field-row">
            <button type="submit" disabled={connecting || !spreadsheetId.trim()}>
              Connect
            </button>
            <button type="button" onClick={() => setMode('view')} disabled={connecting}>
              Cancel
            </button>
          </div>
        </form>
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
    </div>
  );
}
