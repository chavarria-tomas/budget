import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../../core/db/schema';
import { upsertScenario, moveScenarioInOrder } from './api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-scenarios-${dbCounter++}`);
});

async function addScenario(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await upsertScenario(db, id, { name });
  return id;
}

describe('upsertScenario', () => {
  it('carries an existing sortOrder forward when editing', async () => {
    const a = await addScenario('Alpha');
    const b = await addScenario('Bravo');
    await moveScenarioInOrder(db, b, 'up', [a, b]);
    expect((await db.scenarios.get(b))?.sortOrder).toBe(0);

    await upsertScenario(db, b, { name: 'Bravo renamed', annualSpend: 50_000 });

    expect((await db.scenarios.get(b))?.sortOrder).toBe(0);
    expect((await db.scenarios.get(b))?.name).toBe('Bravo renamed');
    expect((await db.scenarios.get(b))?.annualSpend).toBe(50_000);
  });
});

describe('moveScenarioInOrder', () => {
  it('swaps with the previous sibling and persists sortOrder for the whole group', async () => {
    const a = await addScenario('Alpha');
    const b = await addScenario('Bravo');
    const c = await addScenario('Charlie');

    await moveScenarioInOrder(db, c, 'up', [a, b, c]);

    expect((await db.scenarios.get(a))?.sortOrder).toBe(0);
    expect((await db.scenarios.get(c))?.sortOrder).toBe(1);
    expect((await db.scenarios.get(b))?.sortOrder).toBe(2);
  });

  it('swaps with the next sibling when moving down', async () => {
    const a = await addScenario('Alpha');
    const b = await addScenario('Bravo');

    await moveScenarioInOrder(db, a, 'down', [a, b]);

    expect((await db.scenarios.get(a))?.sortOrder).toBe(1);
    expect((await db.scenarios.get(b))?.sortOrder).toBe(0);
  });

  it('is a no-op at the top/bottom boundary', async () => {
    const a = await addScenario('Alpha');
    const b = await addScenario('Bravo');

    await moveScenarioInOrder(db, a, 'up', [a, b]);
    await moveScenarioInOrder(db, b, 'down', [a, b]);

    expect((await db.scenarios.get(a))?.sortOrder).toBeUndefined();
    expect((await db.scenarios.get(b))?.sortOrder).toBeUndefined();
  });

  it('is a no-op for an id not in the sibling list', async () => {
    const a = await addScenario('Alpha');
    await expect(moveScenarioInOrder(db, 'nonexistent', 'up', [a])).resolves.toBeUndefined();
    expect((await db.scenarios.get(a))?.sortOrder).toBeUndefined();
  });
});
