import type { BudgetDB } from '../db/schema';
import { compareHLC } from './hlc';
import { appendValues } from './sheetsClient';
import { eventToRow } from './eventsSheetFormat';

const CHUNK_SIZE = 200;

/** Pushes every locally-unsynced event to the Events tab, HLC-ordered, marking each chunk synced only once the append actually succeeds. */
export async function pushPendingEvents(db: BudgetDB, accessToken: string, spreadsheetId: string): Promise<number> {
  const pending = await db.events.where('synced').equals(0).toArray();
  if (pending.length === 0) return 0;

  pending.sort((a, b) => compareHLC(a.hlc, b.hlc));

  let pushedCount = 0;
  for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
    const chunk = pending.slice(i, i + CHUNK_SIZE);
    await appendValues(accessToken, spreadsheetId, 'Events!A:J', chunk.map(eventToRow));
    await db.events.bulkPut(chunk.map((e) => ({ ...e, synced: 1 as const })));
    pushedCount += chunk.length;
  }
  return pushedCount;
}

export async function countPendingEvents(db: BudgetDB): Promise<number> {
  return db.events.where('synced').equals(0).count();
}
