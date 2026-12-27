import { parseCsv } from './csvFormat';
import type { BudgetDB } from '../../core/db/schema';
import { getOrCreateCategory } from '../categories/api';
import { createTransaction, type TransactionSplitInput } from '../transactions/api';

export interface ImportResult {
  imported: number;
  errors: string[];
}

const REQUIRED_COLUMNS = ['id', 'date', 'amountOriginal', 'categoryName', 'splitAmountOriginal'];

/**
 * Imports transactionsToCsv's own format back in. Always creates NEW transactions
 * (fresh ids, via the normal createTransaction path — so FX resolution etc. all work
 * exactly like manual entry) rather than trying to restore exact original ids; the
 * CSV's `id` column is only a grouping key for re-assembling multi-split rows.
 */
export async function importTransactionsFromCsv(db: BudgetDB, csvText: string): Promise<ImportResult> {
  const rows = parseCsv(csvText);
  if (rows.length === 0) return { imported: 0, errors: [] };

  const [header, ...dataRows] = rows;
  const col = (name: string) => header.indexOf(name);
  const idCol = col('id');
  const dateCol = col('date');
  const payeeCol = col('payee');
  const notesCol = col('notes');
  const currencyCol = col('currency');
  const amountCol = col('amountOriginal');
  const categoryCol = col('categoryName');
  const splitAmountCol = col('splitAmountOriginal');
  const isTransferCol = col('isTransfer');
  const transferAccountCol = col('transferAccountName');

  const missing = REQUIRED_COLUMNS.filter((name) => col(name) === -1);
  if (missing.length > 0) {
    return { imported: 0, errors: [`CSV is missing required column(s): ${missing.join(', ')}`] };
  }

  const accounts = await db.accounts.toArray();
  const accountIdByName = new Map(accounts.map((a) => [a.name, a.id]));

  const groups = new Map<string, string[][]>();
  for (const row of dataRows) {
    const id = row[idCol] ?? '';
    const bucket = groups.get(id);
    if (bucket) bucket.push(row);
    else groups.set(id, [row]);
  }

  let imported = 0;
  const errors: string[] = [];

  for (const [id, groupRows] of groups) {
    try {
      const first = groupRows[0];
      const date = first[dateCol];
      if (!date) throw new Error('missing date');

      const splits: TransactionSplitInput[] = [];
      for (const row of groupRows) {
        const categoryName = row[categoryCol]?.trim();
        const splitAmount = Number(row[splitAmountCol]);
        if (!categoryName) throw new Error('missing category');
        if (!Number.isFinite(splitAmount)) throw new Error('invalid split amount');
        const categoryId = await getOrCreateCategory(db, categoryName);
        splits.push({ categoryId, amountOriginal: splitAmount });
      }

      const isTransfer = isTransferCol !== -1 && first[isTransferCol]?.toLowerCase() === 'true';
      const transferAccountName = transferAccountCol !== -1 ? first[transferAccountCol] : '';
      const transferAccountId = isTransfer ? accountIdByName.get(transferAccountName) : undefined;

      const amountOriginal = Number(first[amountCol]);
      if (!Number.isFinite(amountOriginal)) throw new Error('invalid amount');

      await createTransaction(db, {
        date,
        payee: payeeCol !== -1 ? first[payeeCol] || undefined : undefined,
        notes: notesCol !== -1 ? first[notesCol] || undefined : undefined,
        amountOriginal,
        currency: currencyCol !== -1 ? first[currencyCol] || 'USD' : 'USD',
        splits,
        isTransfer,
        transferAccountId,
      });
      imported++;
    } catch (err) {
      errors.push(`Row "${id}": ${err instanceof Error ? err.message : 'import failed'}`);
    }
  }

  return { imported, errors };
}
