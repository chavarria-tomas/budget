import type { BudgetDB } from '../db/schema';
import { materializeEntity } from '../events/reducer';
import { getValues } from './sheetsClient';
import { rowToEvent } from './eventsSheetFormat';

const CURSOR_KEY = 'sheetsRowCursor';
const HEADER_ROW = 1;

async function getCursor(db: BudgetDB): Promise<number> {
  const record = await db.meta.get(CURSOR_KEY);
  return (record?.value as number | undefined) ?? HEADER_ROW;
}

/**
 * Pulls any Events rows written since the last cursor, dedupes against what's already
 * local (needed even with a cursor — concurrent appends from another device can
 * interleave with this device's own pushes), and replays only the touched entities
 * rather than the whole read model.
 */
export async function pullNewEvents(db: BudgetDB, accessToken: string, spreadsheetId: string): Promise<number> {
  const lastRow = await getCursor(db);
  const startRow = lastRow + 1;

  const rows = await getValues(accessToken, spreadsheetId, `Events!A${startRow}:J`);
  if (rows.length === 0) return 0;

  const existingIds = new Set((await db.events.toArray()).map((e) => e.id));
  const newEvents = rows
    .map(rowToEvent)
    .filter((e): e is NonNullable<typeof e> => e !== null && !existingIds.has(e.id));

  if (newEvents.length > 0) {
    await db.events.bulkPut(newEvents);
    const touched = new Map<string, (typeof newEvents)[number]['entityType']>();
    for (const event of newEvents) touched.set(event.entityId, event.entityType);
    for (const [entityId, entityType] of touched) {
      await materializeEntity(db, entityType, entityId);
    }
  }

  await db.meta.put({ key: CURSOR_KEY, value: startRow + rows.length - 1 });
  return newEvents.length;
}

/**
 * Reads every event id currently present in the Events tab (id-only column, same
 * cheap-read pattern archiveJob.ts uses for its own already-archived checks) — used
 * when connecting, to reconcile local `synced` bookkeeping against the spreadsheet's
 * actual contents instead of trusting it blindly. See finishConnecting in
 * syncEngine.ts for why that trust isn't safe on its own.
 */
export async function listRemoteEventIds(accessToken: string, spreadsheetId: string): Promise<Set<string>> {
  const rows = await getValues(accessToken, spreadsheetId, 'Events!A2:A');
  return new Set(rows.map((r) => r[0]).filter((id): id is string => Boolean(id)));
}
