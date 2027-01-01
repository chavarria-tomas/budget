import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BudgetDB } from '../db/schema';
import { appendEvent } from '../events/append';
import { buildOverviewRows, gatherOverviewData, regenerateOverview, type OverviewData } from './overviewSheet';
import * as sheetsClient from './sheetsClient';
import { DEBIT_ACCOUNT_ID, STOCKS_ACCOUNT_ID } from '../../features/accounts/constants';

vi.mock('./sheetsClient', () => ({
  updateValues: vi.fn(),
  clearValues: vi.fn(),
}));

let db: BudgetDB;
let dbCounter = 0;

beforeEach(() => {
  db = new BudgetDB(`test-overview-${dbCounter++}`);
  vi.mocked(sheetsClient.updateValues).mockReset().mockResolvedValue(undefined);
  vi.mocked(sheetsClient.clearValues).mockReset().mockResolvedValue(undefined);
});

describe('buildOverviewRows', () => {
  it('builds an Accounts section followed by a Transactions section', () => {
    const data: OverviewData = {
      generatedAt: new Date('2026-01-01T00:00:00Z'),
      accounts: [{ name: 'Debit', type: 'debit', balance: '100.00' }],
      transactions: [{ date: '2026-01-01', payee: 'Store', envelope: 'Groceries', amount: '-10.00', currency: 'USD', notes: '' }],
    };
    const rows = buildOverviewRows(data);
    expect(rows[0][0]).toContain('generated');
    expect(rows.some((r) => r[0] === 'Accounts')).toBe(true);
    expect(rows.some((r) => r[0] === 'Transactions')).toBe(true);
    expect(rows.find((r) => r[0] === 'Store')).toBeUndefined(); // payee is column 2, not 1
    expect(rows.find((r) => r[1] === 'Store')).toEqual(['2026-01-01', 'Store', 'Groceries', '-10.00', 'USD', '']);
  });
});

describe('gatherOverviewData', () => {
  it('computes the debit balance from transactions and includes a split envelope joined by comma', async () => {
    await appendEvent(db, 'account', DEBIT_ACCOUNT_ID, 'create', { id: DEBIT_ACCOUNT_ID, name: 'Debit', type: 'debit', currency: 'USD' });
    const catA = crypto.randomUUID();
    const envA = crypto.randomUUID();
    const envB = crypto.randomUUID();
    await appendEvent(db, 'category', catA, 'create', { id: catA, name: 'Cat' });
    await appendEvent(db, 'envelope', envA, 'create', {
      id: envA,
      seriesId: envA,
      name: 'A',
      categoryId: catA,
      period: '2026-01',
      budgeted: 0,
    });
    await appendEvent(db, 'envelope', envB, 'create', {
      id: envB,
      seriesId: envB,
      name: 'B',
      categoryId: catA,
      period: '2026-01',
      budgeted: 0,
    });
    const txId = crypto.randomUUID();
    await appendEvent(db, 'transaction', txId, 'create', {
      id: txId,
      accountId: DEBIT_ACCOUNT_ID,
      date: '2026-01-01',
      payee: 'Store',
      splits: [
        { envelopeId: envA, amountOriginal: -7, amountUsd: -7 },
        { envelopeId: envB, amountOriginal: -3, amountUsd: -3 },
      ],
      amountOriginal: -10,
      currency: 'USD',
      amountUsd: -10,
      fxStatus: 'resolved',
      isTransfer: false,
      needsConfirmation: false,
    });

    const data = await gatherOverviewData(db);
    expect(data.accounts).toEqual([{ name: 'Debit', type: 'debit', balance: '-10.00' }]);
    expect(data.transactions[0].envelope).toBe('A, B');
  });

  it('shows the latest balance snapshot for a non-debit account', async () => {
    await appendEvent(db, 'account', STOCKS_ACCOUNT_ID, 'create', { id: STOCKS_ACCOUNT_ID, name: 'Stocks', type: 'stocks', currency: 'USD' });
    await appendEvent(db, 'balanceSnapshot', crypto.randomUUID(), 'create', {
      id: crypto.randomUUID(),
      accountId: STOCKS_ACCOUNT_ID,
      date: '2026-01-01',
      balanceUsd: 1000,
    });
    await appendEvent(db, 'balanceSnapshot', crypto.randomUUID(), 'create', {
      id: crypto.randomUUID(),
      accountId: STOCKS_ACCOUNT_ID,
      date: '2026-02-01',
      balanceUsd: 1500,
    });

    const data = await gatherOverviewData(db);
    expect(data.accounts).toEqual([{ name: 'Stocks', type: 'stocks', balance: '1500.00' }]);
  });
});

describe('regenerateOverview', () => {
  it('clears the Overview tab then writes the freshly-built rows', async () => {
    await regenerateOverview(db, 'token', 'sheet-1');
    expect(sheetsClient.clearValues).toHaveBeenCalledWith('token', 'sheet-1', 'Overview!A1:Z100000');
    expect(sheetsClient.updateValues).toHaveBeenCalledWith('token', 'sheet-1', 'Overview!A1', expect.any(Array));
  });
});
