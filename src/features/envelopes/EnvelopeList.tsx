import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { EnvelopeComputed } from './rollover';
import type { Envelope } from './types';
import type { Category } from '../categories/types';
import { deleteEnvelope, retryEnvelopeFx } from './api';
import { db } from '../../core/db';
import Sparkline from '../../ui/Sparkline';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface EnvelopeListProps {
  computed: EnvelopeComputed[];
  categories: Category[];
  spentHistoryByCategoryId: Map<string, number[]>;
  onEdit?: (envelope: Envelope) => void;
  /** Hides edit/delete actions — for read-only contexts like the Overview page. */
  readOnly?: boolean;
  /** The envelope currently being edited — its edit form renders inline right below this row instead of at the bottom of the list. */
  editingEnvelopeId?: string;
  editForm?: ReactNode;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function EnvelopeList({
  computed,
  categories,
  spentHistoryByCategoryId,
  onEdit,
  readOnly = false,
  editingEnvelopeId,
  editForm,
}: EnvelopeListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);

  if (computed.length === 0) {
    return <p>No envelopes for this period yet — add one below.</p>;
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  function renderRow({ envelope, spent, rolloverIn, remaining }: EnvelopeComputed) {
    // Editing replaces this row's content with the form in place, inside the same
    // card, rather than opening a second box stacked below it.
    if (editForm && envelope.id === editingEnvelopeId) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-row-editing`} key={envelope.id}>
          {editForm}
        </div>
      );
    }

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
            <Link to={`/envelopes/${envelope.categoryId}`}>{categoryNameById.get(envelope.categoryId) ?? '—'}</Link>
            {target?.recurs === 'yearly' && <span className="badge">yearly: ${target.amount.toFixed(2)}/yr</span>}
            {target && !target.recurs && <span className="badge">goal: ${target.amount.toFixed(2)}</span>}
            {rolloverIn < 0 && <span className="badge badge-warn">debt: {money(rolloverIn)}</span>}
            {goalProgress !== null && <span className="badge">{Math.round(goalProgress * 100)}% there</span>}
            <Sparkline values={spentHistoryByCategoryId.get(envelope.categoryId) ?? []} />
          </span>
          <span className="tabular">
            {money(spent)} / {money(envelope.budgeted)}
            {envelope.currency && envelope.currency !== 'USD' && (
              <div className="sub">
                {(envelope.budgetedOriginal ?? envelope.budgeted).toFixed(2)} {envelope.currency}
                {envelope.fxStatus === 'pending' && (
                  <>
                    {' '}
                    <span className="badge badge-warn">fx pending</span>{' '}
                    <button type="button" onClick={() => retryEnvelopeFx(db, envelope.id)}>
                      Retry fx
                    </button>
                  </>
                )}
              </div>
            )}
          </span>
        </div>
        <div className="bar-track">
          <div className="bar-fill" style={{ width: `${barRatio * 100}%`, background: barColor }} />
        </div>
        <div className="sub detail-line">
          <span>
            Rollover in: <span className="tabular">{money(rolloverIn)}</span> · Remaining:{' '}
            <span className={`tabular ${remaining < 0 ? 'amount-negative' : 'amount-positive'}`}>
              {money(remaining)}
            </span>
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
                  setPendingDelete({ id: envelope.id, label: name });
                }}
              >
                Delete
              </button>
            </span>
          )}
        </div>
      </div>
    );
  }

  // Group children under their parent — organizational only, each child's own
  // budget/rollover/spend math is untouched; only the grouping and a rollup total are
  // computed here, at render time (never stored).
  const byParentId = new Map<string, EnvelopeComputed[]>();
  for (const c of computed) {
    const parentId = categoryById.get(c.envelope.categoryId)?.parentCategoryId;
    if (!parentId) continue;
    const bucket = byParentId.get(parentId);
    if (bucket) bucket.push(c);
    else byParentId.set(parentId, [c]);
  }

  const topLevelIds = new Set<string>();
  const mainByCategoryId = new Map<string, EnvelopeComputed>();
  for (const c of computed) {
    const cat = categoryById.get(c.envelope.categoryId);
    mainByCategoryId.set(c.envelope.categoryId, c);
    if (!cat?.parentCategoryId) topLevelIds.add(c.envelope.categoryId);
  }
  // A parent might have children budgeted this period without having one of its own —
  // still needs a group header even though there's no envelope row to attach it to.
  for (const parentId of byParentId.keys()) topLevelIds.add(parentId);

  const units = [...topLevelIds]
    .map((id) => ({
      id,
      name: categoryNameById.get(id) ?? '—',
      own: mainByCategoryId.get(id),
      children: byParentId.get(id) ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <ConfirmDialog
        open={pendingDelete !== undefined}
        message={`Delete the ${pendingDelete?.label} envelope for this period? This can't be undone.`}
        onConfirm={() => {
          if (pendingDelete) deleteEnvelope(db, pendingDelete.id);
          setPendingDelete(undefined);
        }}
        onCancel={() => setPendingDelete(undefined)}
      />
      {units.map((unit) => (
        <div key={unit.id}>
          {unit.own ? (
            renderRow(unit.own)
          ) : (
            <div className="envelope-group-header hint">{unit.name} (group)</div>
          )}
          {unit.children.length > 0 && (
            <div className="envelope-group">
              <div className="envelope-group-total hint">
                {unit.name} total:{' '}
                {money(unit.children.reduce((sum, c) => sum + c.envelope.budgeted, 0) + (unit.own?.envelope.budgeted ?? 0))}
              </div>
              {unit.children.map((c) => (
                <div className="envelope-child" key={c.envelope.id}>
                  {renderRow(c)}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
