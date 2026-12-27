import type { BudgetDB } from '../db/schema';
import { compactEvents, type CompactionResult } from './archiveJob';

const CURSOR_KEY = 'sheetsRowCursor';

/**
 * Runs the remote archive job, then — only once that's confirmed durable — prunes the
 * local event log to match: pre-cutoff rows are dropped locally (their full-fidelity
 * copies now live in the Archive tab, fetched on demand if ever needed) and replaced
 * with the synthetic snapshot rows the remote job just wrote. Inserting those snapshot
 * events locally is essential, not cosmetic — without them, an entity whose entire
 * history predates the cutoff would be left with zero local events, and the reducer's
 * materializeEntity() treats "zero events" as "this entity was deleted," which would
 * silently wipe it from the read model on a future rebuild. The sync cursor is reset to
 * match the rewritten Events tab so the next pull doesn't re-fetch rows that no longer
 * exist at their old positions.
 */
export async function runCompaction(
  db: BudgetDB,
  accessToken: string,
  spreadsheetId: string,
): Promise<CompactionResult | null> {
  const result = await compactEvents(accessToken, spreadsheetId);
  if (!result) return null;

  const allLocalEvents = await db.events.toArray();
  const toRemoveIds = allLocalEvents.filter((e) => e.hlc.wallTime < result.cutoff).map((e) => e.id);

  if (toRemoveIds.length > 0) {
    await db.events.bulkDelete(toRemoveIds);
  }
  if (result.snapshotEvents.length > 0) {
    await db.events.bulkPut(result.snapshotEvents);
  }

  await db.meta.put({ key: CURSOR_KEY, value: result.totalHotRows });

  return result;
}
