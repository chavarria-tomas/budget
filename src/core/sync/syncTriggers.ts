import type { BudgetDB } from '../db/schema';
import { getSyncStatus, loadConnectionState, syncNow } from './syncEngine';

const INTERVAL_MS = 60_000;

/** Wires up background sync triggers: initial load, reconnecting to the network, the app regaining focus, and a periodic safety-net interval. Every trigger here is silent-only — interactive re-auth can only ever come from an explicit click. */
export function startSyncTriggers(db: BudgetDB): () => void {
  // Once a silent attempt has already failed and left auth in a `needsReconnect` state,
  // every subsequent trigger here would otherwise retry the same silent request and hit
  // the same failure again — on some mobile browsers (third-party cookies blocked) that
  // "silent" request isn't actually silent and surfaces an OS-level permission dialog,
  // so retrying it automatically on a timer/focus-change produces an endless prompt
  // loop. Back off until the user clears it with one explicit (interactive) click.
  function syncIfConnected(): void {
    const status = getSyncStatus();
    if (status.connected && !status.needsReconnect) void syncNow(db, { interactive: false });
  }

  void loadConnectionState(db).then(syncIfConnected);

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') syncIfConnected();
  };

  window.addEventListener('online', syncIfConnected);
  document.addEventListener('visibilitychange', onVisibilityChange);
  const interval = setInterval(syncIfConnected, INTERVAL_MS);

  return () => {
    window.removeEventListener('online', syncIfConnected);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    clearInterval(interval);
  };
}

const WRITE_DEBOUNCE_MS = 1500;
let writeDebounceHandle: ReturnType<typeof setTimeout> | null = null;

/**
 * Called from appendEvent after every local write, so changes reach other devices
 * without waiting for the periodic interval or a focus/online event. Debounced so a
 * burst of writes (a multi-split transaction, CSV import, compaction) coalesces into
 * one sync instead of one per event. Guarded by the same connected/needsReconnect
 * check as the other background triggers — a no-op (no timer even scheduled) for the
 * overwhelmingly common case of sync not being connected, which matters for tests:
 * appendEvent runs in hundreds of them, and none of those connect sync.
 */
export function scheduleSyncAfterWrite(db: BudgetDB): void {
  const status = getSyncStatus();
  if (!status.connected || status.needsReconnect) return;
  if (writeDebounceHandle) clearTimeout(writeDebounceHandle);
  writeDebounceHandle = setTimeout(() => {
    writeDebounceHandle = null;
    void syncNow(db, { interactive: false });
  }, WRITE_DEBOUNCE_MS);
}
