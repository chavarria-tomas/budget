import type { Event, EntityType, Op } from '../events/types';

export const EVENTS_HEADER = [
  'id',
  'deviceId',
  'hlcWall',
  'hlcLogical',
  'createdAt',
  'entityType',
  'entityId',
  'op',
  'payloadJson',
  'schemaVersion',
];

export function eventToRow(event: Event): unknown[] {
  return [
    event.id,
    event.deviceId,
    event.hlc.wallTime,
    event.hlc.logical,
    event.createdAt,
    event.entityType,
    event.entityId,
    event.op,
    JSON.stringify(event.payload),
    event.schemaVersion,
  ];
}

/** Returns null for a malformed row rather than throwing — one bad row shouldn't break the whole pull. */
export function rowToEvent(row: string[]): Event | null {
  const [id, deviceId, hlcWall, hlcLogical, createdAt, entityType, entityId, op, payloadJson, schemaVersion] = row;
  if (!id || !deviceId || !entityId) return null;

  try {
    return {
      id,
      deviceId,
      hlc: { wallTime: Number(hlcWall), logical: Number(hlcLogical), deviceId },
      createdAt: Number(createdAt),
      entityType: entityType as EntityType,
      entityId,
      op: op as Op,
      payload: JSON.parse(payloadJson),
      schemaVersion: Number(schemaVersion),
      synced: 1,
    };
  } catch {
    return null;
  }
}
