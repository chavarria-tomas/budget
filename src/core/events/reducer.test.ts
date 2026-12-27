import { describe, expect, it, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { BudgetDB } from '../db/schema';
import { materializeEntity, rebuildAll } from './reducer';
import type { Event, HLC } from './types';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-reducer-${dbCounter++}`);
});

function hlc(wallTime: number, deviceId = 'device-a'): HLC {
  return { wallTime, logical: 0, deviceId };
}

function categoryEvent(entityId: string, h: HLC, op: Event['op'], name: string): Event {
  return {
    id: crypto.randomUUID(),
    deviceId: h.deviceId,
    hlc: h,
    createdAt: h.wallTime,
    entityType: 'category',
    entityId,
    op,
    payload: { name },
    schemaVersion: 1,
    synced: 0,
  };
}

describe('materializeEntity', () => {
  it('creates a read-model row from a single create event', async () => {
    const id = crypto.randomUUID();
    await db.events.add(categoryEvent(id, hlc(100), 'create', 'Groceries'));
    await materializeEntity(db, 'category', id);
    expect(await db.categories.get(id)).toEqual({ id, name: 'Groceries' });
  });

  it('takes the full payload of the highest-HLC event, not a merge', async () => {
    const id = crypto.randomUUID();
    await db.events.bulkAdd([
      categoryEvent(id, hlc(100), 'create', 'Groceries'),
      categoryEvent(id, hlc(200), 'update', 'Groceries & Dining'),
    ]);
    await materializeEntity(db, 'category', id);
    expect(await db.categories.get(id)).toEqual({ id, name: 'Groceries & Dining' });
  });

  it('removes the row when the highest-HLC event is a delete, regardless of insertion order', async () => {
    const id = crypto.randomUUID();
    await db.events.bulkAdd([
      categoryEvent(id, hlc(200), 'delete', 'Groceries'),
      categoryEvent(id, hlc(100), 'create', 'Groceries'),
    ]);
    await materializeEntity(db, 'category', id);
    expect(await db.categories.get(id)).toBeUndefined();
  });

  it('resurrects an entity if a later-HLC update arrives after a delete', async () => {
    const id = crypto.randomUUID();
    await db.events.bulkAdd([
      categoryEvent(id, hlc(100), 'create', 'Groceries'),
      categoryEvent(id, hlc(200), 'delete', 'Groceries'),
      categoryEvent(id, hlc(300), 'update', 'Groceries (restored)'),
    ]);
    await materializeEntity(db, 'category', id);
    expect(await db.categories.get(id)).toEqual({ id, name: 'Groceries (restored)' });
  });
});

describe('rebuildAll — replay determinism', () => {
  it('converges to the same final state regardless of the order events are replayed in', async () => {
    const id = crypto.randomUUID();
    const events = [
      categoryEvent(id, hlc(100), 'create', 'A'),
      categoryEvent(id, hlc(200), 'update', 'B'),
      categoryEvent(id, hlc(300), 'update', 'C'),
      categoryEvent(id, hlc(400), 'update', 'D'),
      categoryEvent(id, hlc(500), 'update', 'E'),
    ];

    await fc.assert(
      fc.asyncProperty(fc.shuffledSubarray(events, { minLength: events.length, maxLength: events.length }), async (shuffled) => {
        const shuffledDb = new BudgetDB(`test-shuffle-${crypto.randomUUID()}`);
        await shuffledDb.events.bulkAdd(shuffled);
        await rebuildAll(shuffledDb);
        expect(await shuffledDb.categories.get(id)).toEqual({ id, name: 'E' });
        await shuffledDb.delete();
      }),
      { numRuns: 20 },
    );
  });
});
