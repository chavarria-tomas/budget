import type { Table } from 'dexie';
import { compareHLC } from '../sync/hlc';
import type { BudgetDB } from '../db/schema';
import type { Event, EntityType } from './types';

// `any` row type deliberately: this is the one place event dispatch crosses between
// differently-shaped read-model tables. Each feature's own api.ts talks to its table
// with full typing — this boundary only ever calls get/put/delete generically.
export function tableFor(db: BudgetDB, entityType: EntityType): Table<any, string> {
  switch (entityType) {
    case 'transaction':
      return db.transactions;
    case 'envelope':
      return db.envelopes;
    case 'account':
      return db.accounts;
    case 'category':
      return db.categories;
    case 'recurringRule':
      return db.recurringRules;
    case 'balanceSnapshot':
      return db.balanceSnapshots;
    case 'scenario':
      return db.scenarios;
    case 'yearlyGoal':
      return db.yearlyGoals;
  }
}

function latestOf(events: Event[]): Event {
  return events.reduce((a, b) => (compareHLC(a.hlc, b.hlc) >= 0 ? a : b));
}

/** Recomputes one entity's read-model row from its full event history. Order-independent. */
export async function materializeEntity(
  db: BudgetDB,
  entityType: EntityType,
  entityId: string,
): Promise<void> {
  const events = await db.events.where('entityId').equals(entityId).toArray();
  const table = tableFor(db, entityType);
  if (events.length === 0) {
    await table.delete(entityId);
    return;
  }
  const latest = latestOf(events);
  if (latest.op === 'delete') {
    await table.delete(entityId);
  } else {
    await table.put({ id: entityId, ...(latest.payload as object) });
  }
}

/** Rebuilds every read-model table from the full event log. Used for recovery/migrations. */
export async function rebuildAll(db: BudgetDB): Promise<void> {
  await Promise.all([
    db.transactions.clear(),
    db.envelopes.clear(),
    db.accounts.clear(),
    db.categories.clear(),
    db.recurringRules.clear(),
    db.balanceSnapshots.clear(),
    db.scenarios.clear(),
    db.yearlyGoals.clear(),
  ]);

  const all = await db.events.toArray();
  const byEntity = new Map<string, Event[]>();
  for (const event of all) {
    const bucket = byEntity.get(event.entityId);
    if (bucket) bucket.push(event);
    else byEntity.set(event.entityId, [event]);
  }

  for (const events of byEntity.values()) {
    const latest = latestOf(events);
    if (latest.op === 'delete') continue;
    const table = tableFor(db, latest.entityType);
    await table.put({ id: latest.entityId, ...(latest.payload as object) });
  }
}
