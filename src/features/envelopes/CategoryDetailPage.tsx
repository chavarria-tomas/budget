import { useParams, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { formatPeriodLabel } from '../../core/period';
import { computeCategoryEnvelopes } from './rollover';
import type { Envelope } from './types';

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function CategoryDetailPage() {
  const { categoryId } = useParams<{ categoryId: string }>();

  const category = useLiveQuery(() => (categoryId ? db.categories.get(categoryId) : undefined), [categoryId]);
  const envelopes = useLiveQuery(
    () => (categoryId ? db.envelopes.where('categoryId').equals(categoryId).toArray() : Promise.resolve([] as Envelope[])),
    [categoryId],
    [] as Envelope[],
  );
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);

  if (!categoryId) return null;

  const history = computeCategoryEnvelopes(envelopes ?? [], allTransactions ?? []).sort((a, b) =>
    b.envelope.period.localeCompare(a.envelope.period),
  );

  const matchingTransactions = (allTransactions ?? [])
    .flatMap((tx) =>
      tx.splits
        .filter((s) => s.categoryId === categoryId)
        .map((s) => ({ tx, split: s })),
    )
    .sort((a, b) => b.tx.date.localeCompare(a.tx.date));

  return (
    <div>
      <p>
        <Link to="/envelopes">← Back to envelopes</Link>
      </p>
      <h1>{category?.name ?? 'Category'}</h1>

      <h2>Budget history</h2>
      {history.length === 0 ? (
        <p>No envelopes have been set up for this category yet.</p>
      ) : (
        <table className="envelope-table">
          <thead>
            <tr>
              <th>Period</th>
              <th>Budgeted</th>
              <th>Rollover in</th>
              <th>Spent</th>
              <th>Remaining</th>
            </tr>
          </thead>
          <tbody>
            {history.map(({ envelope, spent, rolloverIn, remaining }) => (
              <tr key={envelope.id}>
                <td>{formatPeriodLabel(envelope.period)}</td>
                <td>{money(envelope.budgeted)}</td>
                <td className={rolloverIn < 0 ? 'amount-negative' : undefined}>{money(rolloverIn)}</td>
                <td>{money(spent)}</td>
                <td className={remaining < 0 ? 'amount-negative' : 'amount-positive'}>{money(remaining)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Transactions</h2>
      {matchingTransactions.length === 0 ? (
        <p>No transactions in this category yet.</p>
      ) : (
        <table className="transaction-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Payee</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {matchingTransactions.map(({ tx, split }) => (
              <tr key={`${tx.id}-${split.categoryId}`}>
                <td>{tx.date}</td>
                <td>{tx.payee || '—'}</td>
                <td className={split.amountOriginal < 0 ? 'amount-negative' : 'amount-positive'}>
                  {money(split.amountOriginal)} {tx.currency}
                  {tx.splits.length > 1 && <span className="badge">split</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
