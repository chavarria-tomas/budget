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
