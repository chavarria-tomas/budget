import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { EnvelopeComputed } from './rollover';
import type { Envelope } from './types';
import type { Category } from '../categories/types';
import { deleteEnvelope, retryEnvelopeFx } from './api';
import { moveCategoryInOrder } from '../categories/api';
import { db } from '../../core/db';
import Sparkline from '../../ui/Sparkline';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface MoveContext {
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

// Unset until the user first reorders a sibling group, so this falls back to
// alphabetical until then rather than an arbitrary/undefined order.
function compareBySortOrder(a: Category | undefined, b: Category | undefined): number {
  const oa = a?.sortOrder;
  const ob = b?.sortOrder;
  if (oa !== undefined && ob !== undefined) return oa - ob;
  if (oa !== undefined) return -1;
  if (ob !== undefined) return 1;
  return (a?.name ?? '').localeCompare(b?.name ?? '');
}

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
  /** A parent category with no envelope of its own has no row to attach an edit button
   * to otherwise — this lets its group header open a category-only (no budget) edit form. */
  onEditCategory?: (category: Category) => void;
  editingCategoryId?: string;
  categoryEditForm?: ReactNode;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

// A parent's own envelope that's genuinely doing nothing this period (no budget, no
// spend, not a savings goal) is indistinguishable from not having one at all — once
// it has children, showing it as its own row right under the group header just
// repeats the category's name for no information. Resurfaces on its own the moment
// it picks up real spend or a budget, or if it stops having children (this is only
// ever consulted for a unit that already has some).
function isEmptyOwnEnvelope(c: EnvelopeComputed): boolean {
  return !c.envelope.savingsTarget && c.envelope.budgeted === 0 && c.spent === 0;
}

export default function EnvelopeList({
  computed,
  categories,
  spentHistoryByCategoryId,
  onEdit,
  readOnly = false,
  editingEnvelopeId,
  editForm,
  onEditCategory,
  editingCategoryId,
  categoryEditForm,
}: EnvelopeListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);
  // Collapsed by default — a parent with children shows just its rolled-up total until
  // expanded. Keyed by category id, not envelope id, so it survives switching periods.
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(new Set());

  function toggleGroup(categoryId: string) {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  if (computed.length === 0) {
    return <p>No envelopes for this period yet — add one below.</p>;
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  function renderRow({ envelope, spent, rolloverIn, remaining }: EnvelopeComputed, moveCtx?: MoveContext) {
    // Editing replaces this row's content with the form in place, inside the same
    // card, rather than opening a second box stacked below it.
    if (editForm && envelope.id === editingEnvelopeId) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-row-editing`} key={envelope.id}>
          {editForm}
        </div>
      );
    }
    // Same in-place replacement, keyed by category instead of envelope — this is how
    // a standalone or child category (one with no group header of its own) reaches
    // CategoryForm's rename/reparent/delete at all.
    if (categoryEditForm && envelope.categoryId === editingCategoryId) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-row-editing`} key={envelope.id}>
          {categoryEditForm}
        </div>
      );
    }

    const target = envelope.savingsTarget;
    // No budgeted amount and not a savings goal — this envelope exists purely to track
    // spending in the category (e.g. a parent used for direct, uncategorized-under-it
    // spend), not to measure it against a target. A $0 denominator would otherwise read
    // as "100%+ over budget" the moment anything is spent, which isn't what's meant.
    const isUnbudgeted = !target && envelope.budgeted === 0;
    const moveButtons = !readOnly && moveCtx && (
      <span className="move-buttons">
        <button type="button" aria-label="Move up" disabled={!moveCtx.onMoveUp} onClick={moveCtx.onMoveUp}>
          ▲
        </button>
        <button type="button" aria-label="Move down" disabled={!moveCtx.onMoveDown} onClick={moveCtx.onMoveDown}>
          ▼
        </button>
      </span>
    );
    const actions = !readOnly && onEdit && (
      <span className="actions">
        {moveButtons}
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
        {onEditCategory && (
          <button
            type="button"
            className="secondary-link"
            onClick={() => {
              const category = categoryById.get(envelope.categoryId);
              if (category) onEditCategory(category);
            }}
          >
            Edit category
          </button>
        )}
      </span>
    );

    if (isUnbudgeted) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'}`} key={envelope.id}>
          <div className="top-line">
            <span className="cat-name">
              <Link to={`/envelopes/${envelope.categoryId}`}>{categoryNameById.get(envelope.categoryId) ?? '—'}</Link>
              <span className="badge">no budget set</span>
              <Sparkline values={spentHistoryByCategoryId.get(envelope.categoryId) ?? []} />
            </span>
            <span className="tabular">{money(spent)} spent</span>
          </div>
          <div className="sub detail-line">
            <span>
              Rollover in: <span className="tabular">{money(rolloverIn)}</span> · Net:{' '}
              <span className={`tabular ${remaining < 0 ? 'amount-negative' : 'amount-positive'}`}>
                {money(remaining)}
              </span>
            </span>
            {actions}
          </div>
        </div>
      );
    }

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
            {envelope.currency && (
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
          {actions}
        </div>
      </div>
    );
  }

  interface EnvelopeGroupUnit {
    id: string;
    name: string;
    own?: EnvelopeComputed;
    children: EnvelopeComputed[];
  }

  function renderGroupSummary(unit: EnvelopeGroupUnit, expanded: boolean, moveCtx?: MoveContext) {
    // A pure grouping container (no envelope of its own this period) has no row to
    // attach an "Edit" button to otherwise — its only edit path is here, on the
    // header itself.
    if (categoryEditForm && unit.id === editingCategoryId) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-row-editing`} key={unit.id}>
          {categoryEditForm}
        </div>
      );
    }

    const ownVisible = unit.own && !isEmptyOwnEnvelope(unit.own) ? unit.own : undefined;
    const members = ownVisible ? [ownVisible, ...unit.children] : unit.children;
    const totalBudgeted = members.reduce((sum, c) => sum + c.envelope.budgeted, 0);
    const totalSpent = members.reduce((sum, c) => sum + c.spent, 0);
    const spendRatio = totalBudgeted > 0 ? totalSpent / totalBudgeted : totalSpent > 0 ? 1 : 0;
    const barRatio = Math.min(1, Math.max(0, spendRatio));
    const barColor = spendRatio > 1 ? 'var(--negative)' : 'var(--positive)';

    return (
      <div
        className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-group-toggle`}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => toggleGroup(unit.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleGroup(unit.id);
          }
        }}
      >
        <div className="top-line">
          <span className="cat-name">
            <span className="disclosure-caret" aria-hidden="true">
              {expanded ? '▾' : '▸'}
            </span>{' '}
            {unit.name}
            <span className="badge">
              {members.length} envelope{members.length === 1 ? '' : 's'}
            </span>
            {!readOnly && moveCtx && (
              <span className="move-buttons">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={!moveCtx.onMoveUp}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveCtx.onMoveUp?.();
                  }}
                >
                  ▲
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={!moveCtx.onMoveDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveCtx.onMoveDown?.();
                  }}
                >
                  ▼
                </button>
              </span>
            )}
            {!ownVisible && !readOnly && onEditCategory && (
              <button
                type="button"
                className="secondary-link"
                onClick={(e) => {
                  e.stopPropagation();
                  const category = categoryById.get(unit.id);
                  if (category) onEditCategory(category);
                }}
              >
                Edit category
              </button>
            )}
          </span>
          <span className="tabular">
            {money(totalSpent)} / {money(totalBudgeted)}
          </span>
        </div>
        <div className="bar-track">
          <div className="bar-fill" style={{ width: `${barRatio * 100}%`, background: barColor }} />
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
    // A category can't be its own parent — ignore it as if unset rather than letting
    // a category (however it ended up self-referencing) nest inside itself.
    if (!parentId || parentId === c.envelope.categoryId) continue;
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

  // Top-level groups and ungrouped envelopes share one sibling scope (moved relative
  // to each other); each group's children form their own separate scope.
  const units = [...topLevelIds]
    .map((id) => ({
      id,
      name: categoryNameById.get(id) ?? '—',
      own: mainByCategoryId.get(id),
      children: (byParentId.get(id) ?? [])
        .slice()
        .sort((a, b) => compareBySortOrder(categoryById.get(a.envelope.categoryId), categoryById.get(b.envelope.categoryId))),
    }))
    .sort((a, b) => compareBySortOrder(categoryById.get(a.id), categoryById.get(b.id)));

  const topLevelOrderedIds = units.map((u) => u.id);

  async function moveTopLevel(categoryId: string, direction: 'up' | 'down') {
    await moveCategoryInOrder(db, categoryId, direction, topLevelOrderedIds);
  }

  async function moveChild(categoryId: string, direction: 'up' | 'down', siblingIds: string[]) {
    await moveCategoryInOrder(db, categoryId, direction, siblingIds);
  }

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
      {units.map((unit, index) => {
        const topLevelMoveCtx: MoveContext = {
          onMoveUp: index > 0 ? () => moveTopLevel(unit.id, 'up') : undefined,
          onMoveDown: index < units.length - 1 ? () => moveTopLevel(unit.id, 'down') : undefined,
        };

        if (unit.children.length === 0) {
          return <div key={unit.id}>{unit.own && renderRow(unit.own, topLevelMoveCtx)}</div>;
        }

        // Editing a member of a collapsed group forces it open, so the inline edit
        // form (rendered by renderRow itself) is never hidden behind the toggle.
        // Guarded on editingEnvelopeId being set — otherwise `unit.own?.envelope.id`
        // is `undefined` for a group with no own envelope, which would compare equal
        // to an equally-undefined editingEnvelopeId and force the group permanently
        // open, with no way to collapse it.
        const editingWithinGroup =
          editingEnvelopeId !== undefined &&
          (unit.own?.envelope.id === editingEnvelopeId || unit.children.some((c) => c.envelope.id === editingEnvelopeId));
        const expanded = expandedGroupIds.has(unit.id) || editingWithinGroup;
        const childIds = unit.children.map((c) => c.envelope.categoryId);

        return (
          <div key={unit.id}>
            {renderGroupSummary(unit, expanded, topLevelMoveCtx)}
            {/* The container's own row sits outside the indented block below — it's
                the group header's own direct spend, not one of its children, and
                indenting it alongside them reads as "nested under itself" (its own
                row, labeled with the same name as the header right above it). Its
                order among other top-level items is controlled by the group header's
                own move buttons, not here. Skipped entirely while it's empty (see
                isEmptyOwnEnvelope) — the header already stands in for it. */}
            {expanded && unit.own && !isEmptyOwnEnvelope(unit.own) && renderRow(unit.own)}
            {expanded && unit.children.length > 0 && (
              <div className="envelope-group">
                {unit.children.map((c, childIndex) => (
                  <div className="envelope-child" key={c.envelope.id}>
                    {renderRow(c, {
                      onMoveUp: childIndex > 0 ? () => moveChild(c.envelope.categoryId, 'up', childIds) : undefined,
                      onMoveDown:
                        childIndex < unit.children.length - 1
                          ? () => moveChild(c.envelope.categoryId, 'down', childIds)
                          : undefined,
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
