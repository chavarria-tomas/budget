import { useState } from 'react';
import type { RecurringRule } from './types';
import type { Transaction } from '../transactions/types';
import { deleteRecurringRule } from './api';
import { db } from '../../core/db';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface RecurringListProps {
  rules: RecurringRule[];
  envelopeNameBySeriesId: Map<string, string>;
  transactions: Transaction[];
  onEdit: (rule: RecurringRule) => void;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

function frequencyLabel(freq: RecurringRule['frequency']): string {
  return `every ${freq.interval === 1 ? '' : freq.interval + ' '}${freq.unit}${freq.interval === 1 ? '' : 's'}`;
}

function lastPostedFor(transactions: Transaction[], ruleId: string): Transaction | undefined {
  const matches = transactions.filter((t) => t.recurringRuleId === ruleId);
  if (matches.length === 0) return undefined;
  return matches.reduce((a, b) => (a.date >= b.date ? a : b));
}

export default function RecurringList({ rules, envelopeNameBySeriesId, transactions, onEdit }: RecurringListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);

  if (rules.length === 0) {
    return <p>No recurring rules yet — add one below.</p>;
  }

  return (
    <>
    <ConfirmDialog
      open={pendingDelete !== undefined}
      message={`Delete the recurring rule for ${pendingDelete?.label}? This can't be undone.`}
      onConfirm={() => {
        if (pendingDelete) deleteRecurringRule(db, pendingDelete.id);
        setPendingDelete(undefined);
      }}
      onCancel={() => setPendingDelete(undefined)}
    />
    <table className="recurring-table">
      <thead>
        <tr>
          <th>Payee</th>
          <th>Category</th>
          <th>Amount</th>
          <th>Frequency</th>
          <th>Next due</th>
          <th>Last posted</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rules.map((rule) => {
          const lastPosted = lastPostedFor(transactions, rule.id);
          const mismatch = lastPosted && lastPosted.amountOriginal !== rule.amountOriginal;
          return (
            <tr key={rule.id} className={rule.active ? undefined : 'inactive-row'}>
              <td>{rule.payee || '—'}</td>
              <td>{envelopeNameBySeriesId.get(rule.envelopeId) ?? '—'}</td>
              <td>
                {money(rule.amountOriginal)} {rule.currency}
              </td>
              <td>{frequencyLabel(rule.frequency)}</td>
              <td>{rule.active ? rule.nextDueDate : <span className="hint">inactive</span>}</td>
              <td>
                {lastPosted ? (
                  <>
                    {lastPosted.date}: {money(lastPosted.amountOriginal)} {lastPosted.currency}
                    {mismatch && (
                      <span className="badge badge-warn">
                        expected {money(rule.amountOriginal)} {rule.currency}
                      </span>
                    )}
                  </>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <button type="button" onClick={() => onEdit(rule)}>
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const name = rule.payee || envelopeNameBySeriesId.get(rule.envelopeId) || 'this rule';
                    setPendingDelete({ id: rule.id, label: name });
                  }}
                >
                  Delete
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </>
  );
}
