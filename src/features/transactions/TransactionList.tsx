import { useState } from 'react';
import type { Transaction } from './types';
import { deleteTransaction, confirmTransaction, retryFxForTransaction, markFxOriginalOnly } from './api';
import { db } from '../../core/db';
import { colorForCategory } from '../categories/categoryColor';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface TransactionListProps {
  transactions: Transaction[];
  envelopeNameBySeriesId: Map<string, string>;
  onEdit: (tx: Transaction) => void;
}

function formatAmount(tx: Transaction): string {
  const sign = tx.amountOriginal < 0 ? '-' : '';
  return `${sign}${Math.abs(tx.amountOriginal).toFixed(2)} ${tx.currency}`;
}

// amountUsd is already the rate as of this transaction's own date (resolved at save
// time), not a live rate — showing it is free, not a new conversion.
function formatUsdEquivalent(tx: Transaction): string | null {
  if (tx.currency === 'USD' || tx.amountUsd === null) return null;
  const sign = tx.amountUsd < 0 ? '-' : '';
  return `${sign}$${Math.abs(tx.amountUsd).toFixed(2)}`;
}

export default function TransactionList({ transactions, envelopeNameBySeriesId, onEdit }: TransactionListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);

  if (transactions.length === 0) {
    return <p>No transactions match — try adjusting the filters, or add a new one above.</p>;
  }

  return (
    <div className="card-list">
      <ConfirmDialog
        open={pendingDelete !== undefined}
        message={`Delete this transaction (${pendingDelete?.label})? This can't be undone.`}
        onConfirm={() => {
          if (pendingDelete) deleteTransaction(db, pendingDelete.id);
          setPendingDelete(undefined);
        }}
        onCancel={() => setPendingDelete(undefined)}
      />
      {transactions.map((tx) => {
        const primaryEnvelopeId = tx.splits[0]?.envelopeId;
        const categoryName =
          tx.splits.length > 0
            ? tx.splits.map((s) => envelopeNameBySeriesId.get(s.envelopeId) ?? '—').join(', ')
            : '—';
        return (
          <div
            className="card-row clickable"
            key={tx.id}
            role="button"
            tabIndex={0}
            onClick={() => onEdit(tx)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEdit(tx);
              }
            }}
          >
            <div className="cat-dot" style={{ background: primaryEnvelopeId ? colorForCategory(primaryEnvelopeId) : 'var(--ink-faint)' }} />
            <div className="meta">
              <div className="payee">{tx.payee || categoryName}</div>
              <div className="sub">
                {categoryName} · {tx.date}
                {tx.isTransfer && <span className="badge">transfer</span>}
                {tx.fxStatus === 'pending' && <span className="badge badge-warn">fx pending</span>}
                {tx.needsConfirmation && <span className="badge badge-warn">needs confirmation</span>}
                {tx.tags?.map((tag) => (
                  <span className="badge" key={tag}>
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
            <div className={`amount tabular ${tx.amountOriginal < 0 ? 'amount-negative' : 'amount-positive'}`}>
              {formatAmount(tx)}
              {formatUsdEquivalent(tx) && <div className="sub">≈ {formatUsdEquivalent(tx)}</div>}
            </div>
            <div className="actions">
              {tx.needsConfirmation && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    confirmTransaction(db, tx.id);
                  }}
                >
                  Confirm
                </button>
              )}
              {tx.fxStatus === 'pending' && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      retryFxForTransaction(db, tx.id);
                    }}
                  >
                    Retry fx
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      markFxOriginalOnly(db, tx.id);
                    }}
                  >
                    Keep original
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingDelete({ id: tx.id, label: tx.payee || categoryName });
                }}
              >
                Delete
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
