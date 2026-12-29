import { getDeviceId } from '../ids';
import { nextHLC, EPOCH_HLC } from '../sync/hlc';
import { scheduleSyncAfterWrite } from '../sync/syncTriggers';
import type { BudgetDB } from '../db/schema';
import { materializeEntity, tableFor } from './reducer';
import type { EntityType, Op, HLC, Event } from './types';

const SCHEMA_VERSION = 1;

export async function appendEvent<P>(
  db: BudgetDB,
  entityType: EntityType,
  entityId: string,
  op: Op,
  payload: P,
): Promise<Event<P>> {
  const deviceId = await getDeviceId(db);

  const event = await db.transaction('rw', [db.events, db.meta, tableFor(db, entityType)], async () => {
    const lastHLCRecord = await db.meta.get('lastHLC');
    const lastHLC = (lastHLCRecord?.value as HLC | undefined) ?? EPOCH_HLC;
    const hlc = nextHLC(lastHLC, deviceId);

    const newEvent: Event<P> = {
      id: crypto.randomUUID(),
      deviceId,
      hlc,
      createdAt: Date.now(),
      entityType,
      entityId,
      op,
      payload,
      schemaVersion: SCHEMA_VERSION,
      synced: 0,
    };

    await db.events.add(newEvent);
    await db.meta.put({ key: 'lastHLC', value: hlc });
    await materializeEntity(db, entityType, entityId);
    return newEvent;
  });

  // Best-effort — every local mutation goes through here, so this is the single place
  // that gets sync reaching other devices promptly without waiting on the periodic
  // interval or a focus/online event. See syncTriggers.ts for the debounce/guard.
  scheduleSyncAfterWrite(db);
  return event;
}
