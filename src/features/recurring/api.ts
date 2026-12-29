import type { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { todayISO } from '../../core/period';
import { DEBIT_ACCOUNT_ID } from '../accounts/constants';
import { createTransaction } from '../transactions/api';
import { catchUpOccurrences } from './scheduler';
import type { RecurringRule } from './types';

export interface RecurringRuleInput {
  payee?: string;
  categoryId: string;
  amountOriginal: number;
  currency: string;
  frequency: RecurringRule['frequency'];
  nextDueDate: string;
  active: boolean;
  isTransfer?: boolean;
  transferAccountId?: string;
}

export async function upsertRecurringRule(
  db: BudgetDB,
  id: string | undefined,
  input: RecurringRuleInput,
): Promise<void> {
  const ruleId = id ?? crypto.randomUUID();
  const payload: RecurringRule = {
    id: ruleId,
    accountId: DEBIT_ACCOUNT_ID,
    payee: input.payee,
    categoryId: input.categoryId,
    amountOriginal: input.amountOriginal,
    currency: input.currency,
    frequency: input.frequency,
    nextDueDate: input.nextDueDate,
    active: input.active,
    isTransfer: input.isTransfer,
    transferAccountId: input.isTransfer ? input.transferAccountId : undefined,
  };
  await appendEvent(db, 'recurringRule', ruleId, id ? 'update' : 'create', payload);
}

export async function deleteRecurringRule(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'recurringRule', id, 'delete', {});
}

/**
 * Auto-posts every occurrence due by `asOf` for every active rule, flagged
 * `needsConfirmation` until reviewed. Catches up on multiple missed occurrences if the
 * app wasn't opened for a while, posting one transaction per missed due date rather
 * than skipping ahead. Returns how many transactions were posted.
 *
 * Each rule's catch-up runs inside one Dexie transaction that re-reads the rule fresh
 * before acting — without this, two concurrent calls (two open tabs, or React
 * StrictMode's intentional double-invoke of effects in development) could both read
 * the same stale nextDueDate and both post, since IndexedDB only serializes access
 * *within* a transaction scope, not across separate read-then-write sequences.
 */
export async function postDueRecurringRules(db: BudgetDB, asOf: string = todayISO()): Promise<number> {
  const ruleIds = (await db.recurringRules.toArray()).map((r) => r.id);
  let postedCount = 0;

  for (const ruleId of ruleIds) {
    postedCount += await db.transaction(
      'rw',
      [db.recurringRules, db.events, db.meta, db.transactions],
      async () => {
        const rule = await db.recurringRules.get(ruleId);
        if (!rule || !rule.active) return 0;

        const { dueDates, nextDueDate } = catchUpOccurrences(rule, asOf);
        if (dueDates.length === 0) return 0;

        for (const date of dueDates) {
          await createTransaction(db, {
            date,
            payee: rule.payee,
            amountOriginal: rule.amountOriginal,
            currency: rule.currency,
            splits: [{ categoryId: rule.categoryId, amountOriginal: rule.amountOriginal }],
            isTransfer: rule.isTransfer ?? false,
            transferAccountId: rule.isTransfer ? rule.transferAccountId : undefined,
            needsConfirmation: true,
            recurringRuleId: rule.id,
          });
        }
        await appendEvent(db, 'recurringRule', rule.id, 'update', { ...rule, nextDueDate });
        return dueDates.length;
      },
    );
  }

  return postedCount;
}
