import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from './append';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-append-${dbCounter++}`);
});

describe('appendEvent', () => {
  it('writes an event and immediately materializes the read-model row', async () => {
    const id = crypto.randomUUID();
    await appendEvent(db, 'category', id, 'create', { name: 'Groceries' });

    expect(await db.categories.get(id)).toEqual({ id, name: 'Groceries' });
    const events = await db.events.where('entityId').equals(id).toArray();
    expect(events).toHaveLength(1);
    expect(events[0].synced).toBe(0);
  });

  it('assigns a strictly increasing HLC across successive events from the same device', async () => {
    const id = crypto.randomUUID();
    const e1 = await appendEvent(db, 'category', id, 'create', { name: 'A' });
    const e2 = await appendEvent(db, 'category', id, 'update', { name: 'B' });
    const e3 = await appendEvent(db, 'category', id, 'update', { name: 'C' });

    const hlcs = [e1.hlc, e2.hlc, e3.hlc];
    for (let i = 1; i < hlcs.length; i++) {
      const isLater =
        hlcs[i].wallTime > hlcs[i - 1].wallTime ||
        (hlcs[i].wallTime === hlcs[i - 1].wallTime && hlcs[i].logical > hlcs[i - 1].logical);
      expect(isLater).toBe(true);
    }
    expect(await db.categories.get(id)).toEqual({ id, name: 'C' });
  });

  it('removes the read-model row on delete while keeping the event in the log', async () => {
    const id = crypto.randomUUID();
    await appendEvent(db, 'category', id, 'create', { name: 'A' });
    await appendEvent(db, 'category', id, 'delete', { name: 'A' });

    expect(await db.categories.get(id)).toBeUndefined();
    const events = await db.events.where('entityId').equals(id).toArray();
    expect(events).toHaveLength(2);
  });
});
