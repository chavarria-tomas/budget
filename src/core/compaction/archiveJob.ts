import { compareHLC } from '../sync/hlc';
import { getValues, appendValues, updateValues, clearValues, ensureSheetExists } from '../sync/sheetsClient';
import { eventToRow, rowToEvent, EVENTS_HEADER } from '../sync/eventsSheetFormat';
import type { Event } from '../events/types';

const TWO_YEARS_MS = 2 * 365.25 * 24 * 60 * 60 * 1000;
const SYSTEM_DEVICE_ID = 'system-compaction';

export interface CompactionResult {
  archivedCount: number;
  snapshotEvents: Event[]; // the caller needs these to keep every entity's local event log non-empty (see compactionEngine.ts)
  hotCount: number;
  archiveTabName: string;
  cutoff: number;
  totalHotRows: number; // header + snapshots + hot events — the local sync cursor should match this
}

/**
 * Collapses every entity's pre-cutoff history into one synthetic "as of cutoff" event
 * each (replayed via the same highest-HLC-wins rule as normal materialization), moves
 * the original full-fidelity events to a per-year Archive tab, and rewrites the Events
 * tab to hold just the snapshot rows plus anything from the last ~2 years. Archive-first
 * with a post-write verification, so a failure partway through never loses data and the
 * job is safe to re-run.
 */
export async function compactEvents(
  accessToken: string,
  spreadsheetId: string,
  now: number = Date.now(),
): Promise<CompactionResult | null> {
  const cutoff = now - TWO_YEARS_MS;
  const rows = await getValues(accessToken, spreadsheetId, 'Events!A2:J');
  const allEvents = rows
    .map(rowToEvent)
    .filter((e): e is NonNullable<typeof e> => e !== null);

  const oldEvents = allEvents.filter((e) => e.hlc.wallTime < cutoff);
  const hotEvents = allEvents.filter((e) => e.hlc.wallTime >= cutoff);
  if (oldEvents.length === 0) return null; // nothing old enough to compact yet

  const snapshotEvents = buildSnapshotEvents(oldEvents, cutoff);

  const archiveTabName = `Archive-${new Date(cutoff).getUTCFullYear()}`;
  await ensureSheetExists(accessToken, spreadsheetId, archiveTabName);

  // Archive-first: only rows not already archived (idempotent re-run), then verify
  // every old event actually landed before touching the hot tab at all.
  const alreadyArchived = new Set(
    (await getValues(accessToken, spreadsheetId, `${archiveTabName}!A2:A`)).map((r) => r[0]),
  );
  const toArchive = oldEvents.filter((e) => !alreadyArchived.has(e.id));
  if (toArchive.length > 0) {
    await appendValues(accessToken, spreadsheetId, `${archiveTabName}!A:J`, toArchive.map(eventToRow));
  }

  const verifiedIds = new Set(
    (await getValues(accessToken, spreadsheetId, `${archiveTabName}!A2:A`)).map((r) => r[0]),
  );
  const missing = oldEvents.filter((e) => !verifiedIds.has(e.id));
  if (missing.length > 0) {
    throw new Error(
      `Archive verification failed: ${missing.length} event(s) missing from ${archiveTabName} — Events tab left untouched`,
    );
  }

  const newHotRows = [
    EVENTS_HEADER,
    ...snapshotEvents.map(eventToRow),
    ...[...hotEvents].sort((a, b) => compareHLC(a.hlc, b.hlc)).map(eventToRow),
  ];
  await clearValues(accessToken, spreadsheetId, 'Events!A1:Z1000000');
  await updateValues(accessToken, spreadsheetId, 'Events!A1', newHotRows);

  return {
    archivedCount: toArchive.length,
    snapshotEvents,
    hotCount: hotEvents.length,
    archiveTabName,
    cutoff,
    totalHotRows: newHotRows.length,
  };
}

/** Pure — one synthetic event per entity, collapsing its full pre-cutoff history to its state as of the cutoff. Deleted entities are dropped entirely (nothing to carry forward). */
export function buildSnapshotEvents(oldEvents: Event[], cutoff: number): Event[] {
  const byEntity = new Map<string, Event[]>();
  for (const event of oldEvents) {
    const bucket = byEntity.get(event.entityId);
    if (bucket) bucket.push(event);
    else byEntity.set(event.entityId, [event]);
  }

  const snapshots: Event[] = [];
  for (const events of byEntity.values()) {
    const latest = events.reduce((a, b) => (compareHLC(a.hlc, b.hlc) >= 0 ? a : b));
    if (latest.op === 'delete') continue;
    snapshots.push({
      id: crypto.randomUUID(),
      deviceId: SYSTEM_DEVICE_ID,
      hlc: { wallTime: cutoff, logical: 0, deviceId: SYSTEM_DEVICE_ID },
      createdAt: cutoff,
      entityType: latest.entityType,
      entityId: latest.entityId,
      op: 'create',
      payload: latest.payload,
      schemaVersion: latest.schemaVersion,
      synced: 1,
    });
  }
  return snapshots;
}
