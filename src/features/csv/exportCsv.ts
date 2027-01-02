import { serializeCsv, escapeSpreadsheetFormula } from './csvFormat';
import type { Transaction } from '../transactions/types';

const HEADER = [
  'id',
  'date',
  'payee',
  'notes',
  'currency',
  'amountOriginal',
  'envelopeName',
  'splitAmountOriginal',
  'isTransfer',
  'transferAccountName',
];

/** One CSV row per split, sharing the transaction's id as a grouping key (round-tripped by importCsv). */
export function transactionsToCsv(
  transactions: Transaction[],
  envelopeNameBySeriesId: Map<string, string>,
  accountNameById: Map<string, string>,
): string {
  const rows: string[][] = [HEADER];

  for (const tx of transactions) {
    const splits = tx.splits.length > 0 ? tx.splits : [{ envelopeId: '', amountOriginal: tx.amountOriginal }];
    for (const split of splits) {
      rows.push([
        tx.id,
        tx.date,
        escapeSpreadsheetFormula(tx.payee ?? ''),
        escapeSpreadsheetFormula(tx.notes ?? ''),
        tx.currency,
        String(tx.amountOriginal),
        escapeSpreadsheetFormula(envelopeNameBySeriesId.get(split.envelopeId) ?? ''),
        String(split.amountOriginal),
        String(tx.isTransfer),
        escapeSpreadsheetFormula((tx.transferAccountId && accountNameById.get(tx.transferAccountId)) || ''),
      ]);
    }
  }

  return serializeCsv(rows);
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
