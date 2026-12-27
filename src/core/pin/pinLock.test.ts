import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { hasPinSet, setPin, verifyPin, clearPin } from './pinLock';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-pin-${dbCounter++}`);
});

describe('pinLock', () => {
  it('has no PIN set initially', async () => {
    expect(await hasPinSet(db)).toBe(false);
  });

  it('sets a PIN and verifies it correctly', async () => {
    await setPin(db, '4242');
    expect(await hasPinSet(db)).toBe(true);
    expect(await verifyPin(db, '4242')).toBe(true);
  });

  it('rejects an incorrect PIN', async () => {
    await setPin(db, '4242');
    expect(await verifyPin(db, '0000')).toBe(false);
  });

  it('never stores the PIN in plaintext', async () => {
    await setPin(db, '4242');
    const allMeta = await db.meta.toArray();
    // A substring check against the hex hash/salt would be flaky — a 4-digit run can
    // show up in random hex by coincidence. The real invariant is that no stored field
    // is the raw PIN itself.
    for (const record of allMeta) {
      expect(record.value).not.toBe('4242');
    }
  });

  it('rejects any PIN once cleared', async () => {
    await setPin(db, '4242');
    await clearPin(db);
    expect(await hasPinSet(db)).toBe(false);
    expect(await verifyPin(db, '4242')).toBe(false);
  });

  it('changing the PIN invalidates the old one', async () => {
    await setPin(db, '4242');
    await setPin(db, '1357');
    expect(await verifyPin(db, '4242')).toBe(false);
    expect(await verifyPin(db, '1357')).toBe(true);
  });
});
