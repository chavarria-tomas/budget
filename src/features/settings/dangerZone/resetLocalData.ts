import type { BudgetDB } from '../../../core/db/schema';
import { clearToken } from '../../../core/sync/googleAuth';

/**
 * Deletes the entire local IndexedDB database for this device — every entity table,
 * the full event log, sync connection state, PIN, currency preference, and cached FX
 * rates. Never touches a connected Google Sheets spreadsheet; this is a local-only
 * reset, for when the local state itself is what needs to go (e.g. starting over and
 * pulling clean from a trusted spreadsheet on reconnect), not the synced history.
 *
 * `db` is closed and unusable once this resolves — the caller owns reloading the page
 * afterward (kept out of this function so it stays a plain, testable data operation).
 */
export async function deleteAllLocalData(db: BudgetDB): Promise<void> {
  clearToken();
  await db.delete();
}
