import Dexie, { type EntityTable } from 'dexie';
import type { Event } from '../events/types';
import type { Transaction } from '../../features/transactions/types';
import type { Envelope } from '../../features/envelopes/types';
import type { Account, BalanceSnapshot } from '../../features/accounts/types';
import type { RecurringRule } from '../../features/recurring/types';
import type { Category } from '../../features/categories/types';
import type { Scenario } from '../../features/projections/scenarios/types';
import type { YearlyGoal } from '../../features/yearlyGoal/types';

// Pure cache, not event-sourced — a rate is a derivable fact (what Frankfurter said for
// this date+currency), not user data, so it doesn't need sync/history like the rest.
export interface FxRateCacheEntry {
  key: string; // `${date}:${currency}`
  rate: number; // 1 unit of `currency` in USD
  fetchedAt: number;
}

export class BudgetDB extends Dexie {
  declare meta: EntityTable<{ key: string; value: unknown }, 'key'>;
  declare events: EntityTable<Event, 'id'>;
  declare transactions: EntityTable<Transaction, 'id'>;
  declare envelopes: EntityTable<Envelope, 'id'>;
  declare accounts: EntityTable<Account, 'id'>;
  declare balanceSnapshots: EntityTable<BalanceSnapshot, 'id'>;
  declare recurringRules: EntityTable<RecurringRule, 'id'>;
  declare categories: EntityTable<Category, 'id'>;
  declare scenarios: EntityTable<Scenario, 'id'>;
  declare fxRates: EntityTable<FxRateCacheEntry, 'key'>;
  declare yearlyGoals: EntityTable<YearlyGoal, 'id'>;

  constructor(name = 'budget') {
    super(name);
    this.version(1).stores({
      meta: 'key',
      events: 'id, entityId, entityType, synced',
      transactions: 'id, accountId, date',
      envelopes: 'id, categoryId, period',
      accounts: 'id',
      balanceSnapshots: 'id, accountId, date',
      recurringRules: 'id, accountId, nextDueDate',
      categories: 'id, name',
      scenarios: 'id',
      fxRates: 'key',
    });
    // v2 adds yearlyGoals — every store must be re-listed here, or Dexie drops it.
    this.version(2).stores({
      meta: 'key',
      events: 'id, entityId, entityType, synced',
      transactions: 'id, accountId, date',
      envelopes: 'id, categoryId, period',
      accounts: 'id',
      balanceSnapshots: 'id, accountId, date',
      recurringRules: 'id, accountId, nextDueDate',
      categories: 'id, name',
      scenarios: 'id',
      fxRates: 'key',
      yearlyGoals: 'id, year',
    });
  }
}
