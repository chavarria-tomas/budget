import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { getDefaultCurrency, setDefaultCurrency } from './currencyPreference';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-currency-pref-${dbCounter++}`);
});

describe('default currency preference', () => {
  it('defaults to USD when never set', async () => {
    expect(await getDefaultCurrency(db)).toBe('USD');
  });

  it('persists a normalized (trimmed, uppercased) currency code', async () => {
    await setDefaultCurrency(db, ' sgd ');
    expect(await getDefaultCurrency(db)).toBe('SGD');
  });

  it('falls back to USD if set to an empty value', async () => {
    await setDefaultCurrency(db, 'SGD');
    await setDefaultCurrency(db, '   ');
    expect(await getDefaultCurrency(db)).toBe('USD');
  });
});
