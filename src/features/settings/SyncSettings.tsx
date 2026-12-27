import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { useSyncStatus } from '../../core/sync/useSyncStatus';
import { connectNew, connectExisting, disconnect, syncNow } from '../../core/sync/syncEngine';

function formatTimestamp(ms: number | null): string {
  if (ms === null) return 'never';
  return new Date(ms).toLocaleString();
}

export default function SyncSettings() {
  const status = useSyncStatus();
  const [mode, setMode] = useState<'view' | 'connect-existing'>('view');
  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [connecting, setConnecting] = useState(false);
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
        </div>
      )}

      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
