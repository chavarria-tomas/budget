import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { upsertRecurringRule, postDueRecurringRules } from './api';
import { confirmTransaction } from '../transactions/api';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-recurring-${dbCounter++}`);
});

async function makeCategory(name: string): Promise<string> {
  const id = crypto.randomUUID();
  await appendEvent(db, 'category', id, 'create', { id, name });
  return id;
}

describe('postDueRecurringRules', () => {
  it('posts a due occurrence flagged needsConfirmation, and advances nextDueDate', async () => {
    const categoryId = await makeCategory('Subscriptions');
    await upsertRecurringRule(db, undefined, {
      payee: 'Netflix',
      categoryId,
      amountOriginal: -15.99,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-15',
      active: true,
    });

    const posted = await postDueRecurringRules(db, '2026-01-20');
    expect(posted).toBe(1);

    const transactions = await db.transactions.toArray();
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({
      date: '2026-01-15',
      payee: 'Netflix',
      amountOriginal: -15.99,
      needsConfirmation: true,
    });

    const rules = await db.recurringRules.toArray();
    expect(rules[0].nextDueDate).toBe('2026-02-15');
  });

  it('does not post anything before the due date, and is idempotent on repeated calls', async () => {
    const categoryId = await makeCategory('Rent');
    await upsertRecurringRule(db, undefined, {
      categoryId,
      amountOriginal: -2000,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-03-01',
      active: true,
    });

    expect(await postDueRecurringRules(db, '2026-02-15')).toBe(0);
    expect(await postDueRecurringRules(db, '2026-03-01')).toBe(1);
    expect(await postDueRecurringRules(db, '2026-03-01')).toBe(0); // already posted, nextDueDate moved past asOf
    expect(await db.transactions.count()).toBe(1);
  });

  it('catches up multiple missed months in one pass if the app was not opened for a while', async () => {
    const categoryId = await makeCategory('Gym');
    await upsertRecurringRule(db, undefined, {
      categoryId,
      amountOriginal: -40,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-01',
      active: true,
    });

    const posted = await postDueRecurringRules(db, '2026-04-10');
    expect(posted).toBe(4);
    const dates = (await db.transactions.toArray()).map((t) => t.date).sort();
    expect(dates).toEqual(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']);
  });

  it('does not double-post when called concurrently (e.g. two open tabs, or React StrictMode double-invoking effects)', async () => {
    const categoryId = await makeCategory('Subscriptions');
    await upsertRecurringRule(db, undefined, {
      payee: 'Netflix',
      categoryId,
      amountOriginal: -15.99,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-15',
      active: true,
    });

    const [a, b] = await Promise.all([
      postDueRecurringRules(db, '2026-01-20'),
      postDueRecurringRules(db, '2026-01-20'),
    ]);

    expect(a + b).toBe(1);
    expect(await db.transactions.count()).toBe(1);
  });

  it('posts a recurring transfer rule as a transfer transaction', async () => {
    const categoryId = await makeCategory('Investing');
    await upsertRecurringRule(db, undefined, {
      categoryId,
      amountOriginal: -500,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-01',
      active: true,
      isTransfer: true,
      transferAccountId: 'account-stocks',
    });

    await postDueRecurringRules(db, '2026-01-01');
    const [tx] = await db.transactions.toArray();
    expect(tx.isTransfer).toBe(true);
    expect(tx.transferAccountId).toBe('account-stocks');
  });

  it('skips inactive rules', async () => {
    const categoryId = await makeCategory('Cancelled');
    await upsertRecurringRule(db, undefined, {
      categoryId,
      amountOriginal: -10,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-01',
      active: false,
    });

    expect(await postDueRecurringRules(db, '2026-06-01')).toBe(0);
  });
});

describe('confirmTransaction', () => {
  it('clears needsConfirmation without touching other fields', async () => {
    const categoryId = await makeCategory('Subscriptions');
    await upsertRecurringRule(db, undefined, {
      categoryId,
      amountOriginal: -9.99,
      currency: 'USD',
      frequency: { unit: 'month', interval: 1 },
      nextDueDate: '2026-01-01',
      active: true,
    });
    await postDueRecurringRules(db, '2026-01-01');

    const [tx] = await db.transactions.toArray();
    await confirmTransaction(db, tx.id);

    const updated = await db.transactions.get(tx.id);
    expect(updated?.needsConfirmation).toBe(false);
    expect(updated?.amountOriginal).toBe(-9.99);
  });
});
