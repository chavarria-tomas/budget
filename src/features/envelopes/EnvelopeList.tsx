import { Link } from 'react-router-dom';
import type { EnvelopeComputed } from './rollover';
import type { Envelope } from './types';
import { deleteEnvelope } from './api';
import { db } from '../../core/db';
import Sparkline from '../../ui/Sparkline';

interface EnvelopeListProps {
  computed: EnvelopeComputed[];
  categoryNameById: Map<string, string>;
  spentHistoryByCategoryId: Map<string, number[]>;
  onEdit?: (envelope: Envelope) => void;
  /** Hides edit/delete actions — for read-only contexts like the Overview page. */
  readOnly?: boolean;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function EnvelopeList({
  computed,
  categoryNameById,
  spentHistoryByCategoryId,
  onEdit,
  readOnly = false,
}: EnvelopeListProps) {
  if (computed.length === 0) {
    return <p>No envelopes for this period yet — add one below.</p>;
  }

  return (
    <div>
      {computed.map(({ envelope, spent, rolloverIn, remaining }) => {
        const target = envelope.savingsTarget;
        // `remaining` already reflects the full rollover chain, so for a savings goal
        // (where you're not spending against it monthly) it IS the accumulated balance
        // built toward the target so far — the bar tracks that instead of spend ratio.
        const goalProgress = target && target.amount > 0 ? Math.min(1, Math.max(0, remaining / target.amount)) : null;
        const spendRatio = envelope.budgeted > 0 ? spent / envelope.budgeted : spent > 0 ? 1 : 0;
        const barRatio = goalProgress ?? Math.min(1, Math.max(0, spendRatio));
        const barColor = goalProgress !== null ? 'var(--accent)' : spendRatio > 1 ? 'var(--negative)' : 'var(--positive)';

        return (
          <div className={`envelope-row${readOnly ? '' : ' envelope-card'}`} key={envelope.id}>
            <div className="top-line">
              <span className="cat-name">
                <Link to={`/envelopes/${envelope.categoryId}`}>
                  {categoryNameById.get(envelope.categoryId) ?? '—'}
                </Link>
                {target && <span className="badge">goal: ${target.amount.toFixed(2)}</span>}
                {rolloverIn < 0 && <span className="badge badge-warn">debt: {money(rolloverIn)}</span>}
                {goalProgress !== null && <span className="badge">{Math.round(goalProgress * 100)}% there</span>}
                <Sparkline values={spentHistoryByCategoryId.get(envelope.categoryId) ?? []} />
              </span>
              <span className="tabular">
                {money(spent)} / {money(envelope.budgeted)}
              </span>
            </div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${barRatio * 100}%`, background: barColor }} />
            </div>
            <div className="sub detail-line">
              <span>
                Rollover in: <span className="tabular">{money(rolloverIn)}</span> · Remaining:{' '}
                <span className={`tabular ${remaining < 0 ? 'amount-negative' : 'amount-positive'}`}>{money(remaining)}</span>
              </span>
              {!readOnly && onEdit && (
                <span className="actions">
                  <button type="button" onClick={() => onEdit(envelope)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const name = categoryNameById.get(envelope.categoryId) ?? 'this envelope';
                      if (window.confirm(`Delete the ${name} envelope for this period? This can't be undone.`)) {
                        deleteEnvelope(db, envelope.id);
                      }
                    }}
                  >
                    Delete
                  </button>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
