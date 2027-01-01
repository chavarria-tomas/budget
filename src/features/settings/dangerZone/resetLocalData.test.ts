import { describe, expect, it, vi } from 'vitest';
import { BudgetDB } from '../../../core/db/schema';
import { appendEvent } from '../../../core/events/append';
import { deleteAllLocalData } from './resetLocalData';
import * as googleAuth from '../../../core/sync/googleAuth';

vi.mock('../../../core/sync/googleAuth', () => ({
  clearToken: vi.fn(),
}));

describe('deleteAllLocalData', () => {
  it('wipes every table, including ones outside the event-sourced entity tables, for good', async () => {
    const name = `test-reset-${crypto.randomUUID()}`;
    const db = new BudgetDB(name);
    const catId = crypto.randomUUID();
    await appendEvent(db, 'category', catId, 'create', { id: catId, name: 'Groceries' });
    await db.meta.put({ key: 'defaultCurrency', value: 'EUR' });

    await deleteAllLocalData(db);

    // Reopen fresh under the same name — proves the underlying IndexedDB database was
    // actually deleted, not just this in-memory Dexie instance cleared.
    const reopened = new BudgetDB(name);
    expect(await reopened.categories.count()).toBe(0);
    expect(await reopened.events.count()).toBe(0);
    expect(await reopened.meta.get('defaultCurrency')).toBeUndefined();
  });

  it('clears the cached Google auth token too', async () => {
    const db = new BudgetDB(`test-reset-${crypto.randomUUID()}`);
    await deleteAllLocalData(db);
    expect(googleAuth.clearToken).toHaveBeenCalled();
  });
});
