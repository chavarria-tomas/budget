import { useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { todayISO } from '../../core/period';
import { listEnvelopeSeries } from '../envelopes/api';
import { transactionsToCsv, downloadCsv } from './exportCsv';
import { importTransactionsFromCsv, type ImportResult } from './importCsv';

export default function CsvSettings() {
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const envelopeSeries = useLiveQuery(() => listEnvelopeSeries(db), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);

  function handleExport() {
    const envelopeNameBySeriesId = new Map((envelopeSeries ?? []).map((e) => [e.seriesId, e.name]));
    const accountNameById = new Map((accounts ?? []).map((a) => [a.id, a.name]));
    const csv = transactionsToCsv(transactions ?? [], envelopeNameBySeriesId, accountNameById);
    downloadCsv(`budget-export-${todayISO()}.csv`, csv);
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    const text = await file.text();
    const result = await importTransactionsFromCsv(db, text);
    setImportResult(result);
    setImporting(false);
    e.target.value = ''; // allow re-selecting the same file later
  }

  return (
    <div>
      <h2>CSV export / import</h2>
      <div className="field-row">
        <button type="button" onClick={handleExport}>
          Export transactions to CSV
        </button>
      </div>
      <div className="field-row">
        <label htmlFor="csv-import">Import CSV</label>
        <input id="csv-import" type="file" accept=".csv,text/csv" onChange={handleImportFile} disabled={importing} />
      </div>
      {importing && <p className="hint">Importing…</p>}
      {importResult && (
        <div>
          <p className={importResult.errors.length > 0 ? 'form-error' : 'hint'}>
            {importResult.imported} transaction(s) imported.
            {importResult.errors.length > 0 && ` ${importResult.errors.length} row(s) failed.`}
          </p>
          {importResult.errors.length > 0 && (
            <ul>
              {importResult.errors.map((err) => (
                <li key={err} className="form-error">
                  {err}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
