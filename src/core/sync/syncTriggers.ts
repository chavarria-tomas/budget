import type { BudgetDB } from '../db/schema';
import { getSyncStatus, loadConnectionState, syncNow } from './syncEngine';

const INTERVAL_MS = 60_000;

/** Wires up background sync triggers: initial load, reconnecting to the network, the app regaining focus, and a periodic safety-net interval. Every trigger here is silent-only — interactive re-auth can only ever come from an explicit click. */
export function startSyncTriggers(db: BudgetDB): () => void {
  function syncIfConnected(): void {
    if (getSyncStatus().connected) void syncNow(db, { interactive: false });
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
