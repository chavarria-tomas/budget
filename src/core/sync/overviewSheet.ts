import type { BudgetDB } from '../db/schema';
import { updateValues, clearValues } from './sheetsClient';
import { ACCOUNT_TYPE_DISPLAY_ORDER } from '../../features/accounts/constants';
import { listEnvelopeSeries } from '../../features/envelopes/api';

function money(n: number): string {
  return n.toFixed(2);
}

export interface OverviewData {
  generatedAt: Date;
  accounts: { name: string; type: string; balance: string }[];
  transactions: {
    date: string;
    payee: string;
    envelope: string;
    amount: string;
    currency: string;
    notes: string;
  }[];
}

/** Pure — turns already-fetched data into the Overview tab's row grid. Purely for human browsing in Sheets; never read back by the app. */
export function buildOverviewRows(data: OverviewData): string[][] {
  const rows: string[][] = [];
  rows.push([`Budget — generated ${data.generatedAt.toISOString()}`]);
  rows.push([]);

  rows.push(['Accounts']);
  rows.push(['Name', 'Type', 'Balance (USD)']);
  for (const account of data.accounts) {
    rows.push([account.name, account.type, account.balance]);
  }
  rows.push([]);

  rows.push(['Transactions']);
  rows.push(['Date', 'Payee', 'Envelope', 'Amount', 'Currency', 'Notes']);
  for (const tx of data.transactions) {
    rows.push([tx.date, tx.payee, tx.envelope, tx.amount, tx.currency, tx.notes]);
  }

  return rows;
}

export async function gatherOverviewData(db: BudgetDB): Promise<OverviewData> {
  const [accounts, transactions, envelopeSeries, snapshots] = await Promise.all([
    db.accounts.toArray(),
    db.transactions.orderBy('date').reverse().toArray(),
    listEnvelopeSeries(db),
    db.balanceSnapshots.toArray(),
  ]);
  const envelopeNameBySeriesId = new Map(envelopeSeries.map((e) => [e.seriesId, e.name]));

  const accountRows = [...accounts]
    .sort((a, b) => ACCOUNT_TYPE_DISPLAY_ORDER.indexOf(a.type) - ACCOUNT_TYPE_DISPLAY_ORDER.indexOf(b.type))
    .map((account) => {
      if (account.type === 'debit') {
        const balance = transactions.reduce((sum, tx) => sum + (tx.amountUsd ?? 0), 0);
        return { name: account.name, type: account.type, balance: money(balance) };
      }
      const snapshot = snapshots
        .filter((s) => s.accountId === account.id)
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1);
      return {
        name: account.name,
        type: account.type,
        balance: snapshot ? money(snapshot.balanceUsd) : 'no balance recorded',
      };
    });

  return {
    generatedAt: new Date(),
    accounts: accountRows,
    transactions: transactions.map((tx) => ({
      date: tx.date,
      payee: tx.payee ?? '',
      envelope: tx.splits.map((s) => envelopeNameBySeriesId.get(s.envelopeId) ?? '').join(', '),
      amount: money(tx.amountOriginal),
      currency: tx.currency,
      notes: tx.notes ?? '',
    })),
  };
}

export async function regenerateOverview(db: BudgetDB, accessToken: string, spreadsheetId: string): Promise<void> {
  const data = await gatherOverviewData(db);
  const rows = buildOverviewRows(data);
  await clearValues(accessToken, spreadsheetId, 'Overview!A1:Z100000');
  if (rows.length > 0) {
    await updateValues(accessToken, spreadsheetId, 'Overview!A1', rows);
  }
}
