import { describe, expect, it } from 'vitest';
import { eventToRow, rowToEvent } from './eventsSheetFormat';
import type { Event } from '../events/types';

function sampleEvent(): Event {
  return {
    id: 'evt-1',
    deviceId: 'device-a',
    hlc: { wallTime: 1000, logical: 2, deviceId: 'device-a' },
    createdAt: 1000,
    entityType: 'category',
    entityId: 'cat-1',
    op: 'create',
    payload: { id: 'cat-1', name: 'Groceries' },
    schemaVersion: 1,
    synced: 0,
  };
}

describe('eventToRow / rowToEvent', () => {
  it('round-trips an event through row serialization', () => {
    const event = sampleEvent();
    const row = eventToRow(event).map(String); // Sheets API would return everything as strings
    const parsed = rowToEvent(row);
    expect(parsed).toEqual({ ...event, synced: 1 }); // pulled events are always marked synced
  });

  it('round-trips a payload with nested objects and arrays', () => {
    const event: Event = {
      ...sampleEvent(),
      entityType: 'transaction',
      payload: { splits: [{ categoryId: 'a', amountOriginal: -7 }, { categoryId: 'b', amountOriginal: -3 }], amountOriginal: -10 },
    };
    const row = eventToRow(event).map(String);
    const parsed = rowToEvent(row);
    expect(parsed?.payload).toEqual(event.payload);
  });

  it('returns null for a row missing required fields', () => {
    expect(rowToEvent(['', 'device-a', '1000', '0', '1000', 'category', 'cat-1', 'create', '{}', '1'])).toBeNull();
    expect(rowToEvent(['evt-1', '', '1000', '0', '1000', 'category', 'cat-1', 'create', '{}', '1'])).toBeNull();
  });

  it('returns null for invalid JSON payload rather than throwing', () => {
    expect(rowToEvent(['evt-1', 'device-a', '1000', '0', '1000', 'category', 'cat-1', 'create', '{not json', '1'])).toBeNull();
  });
});
