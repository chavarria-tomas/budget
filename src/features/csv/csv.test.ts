import { describe, expect, it, beforeEach } from 'vitest';
import { BudgetDB } from '../../core/db/schema';
import { appendEvent } from '../../core/events/append';
import { transactionsToCsv } from './exportCsv';
import { importTransactionsFromCsv } from './importCsv';
import { createTransaction } from '../transactions/api';
import { DEBIT_ACCOUNT_ID, STOCKS_ACCOUNT_ID } from '../accounts/constants';

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-csv-${dbCounter++}`);
});

/** Seeds a category and one envelope under it, returning the envelope's seriesId. */
async function makeEnvelope(targetDb: BudgetDB, name: string): Promise<string> {
  const categoryId = crypto.randomUUID();
  await appendEvent(targetDb, 'category', categoryId, 'create', { id: categoryId, name });
  const envelopeId = crypto.randomUUID();
  await appendEvent(targetDb, 'envelope', envelopeId, 'create', {
    id: envelopeId,
    seriesId: envelopeId,
    name,
    categoryId,
    period: '2026-01',
    budgeted: 0,
  });
  return envelopeId;
}

async function seedAccounts() {
  await appendEvent(db, 'account', DEBIT_ACCOUNT_ID, 'create', { id: DEBIT_ACCOUNT_ID, name: 'Debit', type: 'debit', currency: 'USD' });
  await appendEvent(db, 'account', STOCKS_ACCOUNT_ID, 'create', { id: STOCKS_ACCOUNT_ID, name: 'Stocks', type: 'stocks', currency: 'USD' });
}

describe('CSV export/import round-trip', () => {
  it('round-trips a simple single-envelope transaction, matching by name into the target db', async () => {
    await seedAccounts();
    const envelopeId = await makeEnvelope(db, 'Groceries');
    await createTransaction(db, {
      date: '2026-01-15',
      payee: 'Whole Foods',
      notes: 'weekly shop',
      amountOriginal: -60,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -60 }],
      isTransfer: false,
    });

    const envelopeNameBySeriesId = new Map([[envelopeId, 'Groceries']]);
    const accountNameById = new Map<string, string>();
    const csv = transactionsToCsv(await db.transactions.toArray(), envelopeNameBySeriesId, accountNameById);

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    const freshEnvelopeId = await makeEnvelope(freshDb, 'Groceries');
    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.errors).toEqual([]);
    expect(result.imported).toBe(1);

    const [imported] = await freshDb.transactions.toArray();
    expect(imported.date).toBe('2026-01-15');
    expect(imported.payee).toBe('Whole Foods');
    expect(imported.notes).toBe('weekly shop');
    expect(imported.amountOriginal).toBe(-60);
    expect(imported.splits).toHaveLength(1);
    expect(imported.splits[0].amountOriginal).toBe(-60);
    expect(imported.splits[0].envelopeId).toBe(freshEnvelopeId); // matched by name, not the source's id
  });

  it('round-trips a split transaction across multiple envelopes', async () => {
    await seedAccounts();
    const envA = await makeEnvelope(db, 'Envelope A');
    const envB = await makeEnvelope(db, 'Envelope B');
    await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -10,
      currency: 'USD',
      splits: [
        { envelopeId: envA, amountOriginal: -7 },
        { envelopeId: envB, amountOriginal: -3 },
      ],
      isTransfer: false,
    });

    const envelopeNameBySeriesId = new Map([
      [envA, 'Envelope A'],
      [envB, 'Envelope B'],
    ]);
    const csv = transactionsToCsv(await db.transactions.toArray(), envelopeNameBySeriesId, new Map());

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    await makeEnvelope(freshDb, 'Envelope A');
    await makeEnvelope(freshDb, 'Envelope B');
    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.imported).toBe(1);

    const [imported] = await freshDb.transactions.toArray();
    expect(imported.splits).toHaveLength(2);
    expect(imported.splits.map((s) => s.amountOriginal).sort()).toEqual([-7, -3].sort());
  });

  it('round-trips a transfer transaction, resolving the account by name', async () => {
    await seedAccounts();
    const envelopeId = await makeEnvelope(db, 'Investing');
    await createTransaction(db, {
      date: '2026-01-15',
      amountOriginal: -500,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -500 }],
      isTransfer: true,
      transferAccountId: STOCKS_ACCOUNT_ID,
    });

    const envelopeNameBySeriesId = new Map([[envelopeId, 'Investing']]);
    const accountNameById = new Map([[STOCKS_ACCOUNT_ID, 'Stocks']]);
    const csv = transactionsToCsv(await db.transactions.toArray(), envelopeNameBySeriesId, accountNameById);

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    await appendEvent(freshDb, 'account', STOCKS_ACCOUNT_ID, 'create', { id: STOCKS_ACCOUNT_ID, name: 'Stocks', type: 'stocks', currency: 'USD' });
    await makeEnvelope(freshDb, 'Investing');

    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.errors).toEqual([]);
    const [imported] = await freshDb.transactions.toArray();
    expect(imported.isTransfer).toBe(true);
    expect(imported.transferAccountId).toBe(STOCKS_ACCOUNT_ID);
  });

  it('handles special characters (commas, quotes) in payee/notes through a full round-trip', async () => {
    await seedAccounts();
    const envelopeId = await makeEnvelope(db, 'Dining');
    await createTransaction(db, {
      date: '2026-01-15',
      payee: 'Smith, Jones & Co.',
      notes: 'said "hello"\nsecond line',
      amountOriginal: -20,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -20 }],
      isTransfer: false,
    });

    const envelopeNameBySeriesId = new Map([[envelopeId, 'Dining']]);
    const csv = transactionsToCsv(await db.transactions.toArray(), envelopeNameBySeriesId, new Map());

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    await makeEnvelope(freshDb, 'Dining');
    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.imported).toBe(1);
    const [imported] = await freshDb.transactions.toArray();
    expect(imported.payee).toBe('Smith, Jones & Co.');
    expect(imported.notes).toBe('said "hello"\nsecond line');
  });

  it('neutralizes a formula-injection payee/note on export, then recovers the original text on re-import', async () => {
    await seedAccounts();
    const envelopeId = await makeEnvelope(db, 'Dining');
    await createTransaction(db, {
      date: '2026-01-15',
      payee: '=HYPERLINK("http://evil.example/",A1)',
      notes: '@SUM(A1:A99)',
      amountOriginal: -20,
      currency: 'USD',
      splits: [{ envelopeId, amountOriginal: -20 }],
      isTransfer: false,
    });

    const envelopeNameBySeriesId = new Map([[envelopeId, 'Dining']]);
    const csv = transactionsToCsv(await db.transactions.toArray(), envelopeNameBySeriesId, new Map());

    // Neither risky field reaches the CSV with a live leading formula character.
    expect(csv).not.toMatch(/,=HYPERLINK/);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'@SUM(A1:A99)");

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    await makeEnvelope(freshDb, 'Dining');
    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.imported).toBe(1);
    const [imported] = await freshDb.transactions.toArray();
    expect(imported.payee).toBe('=HYPERLINK("http://evil.example/",A1)');
    expect(imported.notes).toBe('@SUM(A1:A99)');
  });

  it('falls back to the Uncategorized envelope when the name has no match in the target db', async () => {
    const csv = [
      'id,date,payee,notes,currency,amountOriginal,envelopeName,splitAmountOriginal,isTransfer,transferAccountName',
      'x-1,2026-01-01,Store,,USD,-10,Some Unknown Envelope,-10,false,',
    ].join('\n');

    const freshDb = new BudgetDB(`test-csv-import-${dbCounter++}`);
    const result = await importTransactionsFromCsv(freshDb, csv);
    expect(result.errors).toEqual([]);
    expect(result.imported).toBe(1);
  });
});

describe('importTransactionsFromCsv error handling', () => {
  it('reports missing required columns without throwing', async () => {
    const result = await importTransactionsFromCsv(db, 'foo,bar\n1,2');
    expect(result.imported).toBe(0);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('skips a malformed row but still imports the valid ones', async () => {
    const csv = [
      'id,date,payee,notes,currency,amountOriginal,envelopeName,splitAmountOriginal,isTransfer,transferAccountName',
      'good-1,2026-01-01,Store,,USD,-10,Groceries,-10,false,',
      'bad-1,,BrokenRow,,USD,not-a-number,Groceries,not-a-number,false,',
    ].join('\n');

    const result = await importTransactionsFromCsv(db, csv);
    expect(result.imported).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(await db.transactions.count()).toBe(1);
  });

  it('returns zero imported for an empty CSV', async () => {
    expect(await importTransactionsFromCsv(db, '')).toEqual({ imported: 0, errors: [] });
  });
});
