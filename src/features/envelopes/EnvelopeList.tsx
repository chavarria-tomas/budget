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
  spentHistoryBySeriesId: Map<string, number[]>;
  onEdit?: (envelope: Envelope) => void;
  /** Categories are named here too (their own heading, never just implied by an envelope's row) — this is what opens CategoryForm, in place of a separate "manage categories" list. */
  onEditCategory?: (category: Category) => void;
  /** Hides edit/delete actions — for read-only contexts like the Overview page. */
  readOnly?: boolean;
  /** The envelope currently being edited — its edit form renders inline right below this row instead of at the bottom of the list. */
  editingEnvelopeId?: string;
  editForm?: ReactNode;
  /** The category currently being edited — its edit form renders inline in place of that category's heading. */
  editingCategoryId?: string;
  categoryEditForm?: ReactNode;
}

function money(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toFixed(2)}`;
}

export default function EnvelopeList({
  computed,
  categories,
  spentHistoryBySeriesId,
  onEdit,
  onEditCategory,
  readOnly = false,
  editingEnvelopeId,
  editForm,
  editingCategoryId,
  categoryEditForm,
}: EnvelopeListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | undefined>(undefined);
  // Collapsed by default — a category with several envelopes (or children) shows just
  // its rolled-up total until expanded. Keyed by category id, so it survives switching
  // periods.
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(new Set());

  function toggleGroup(categoryId: string) {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  if (categories.length === 0) {
    return <p>No categories yet — add one below.</p>;
  }

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  // Every caller of these two sits inside a clickable, foldable heading row now
  // (stopPropagation keeps a button press from also toggling the fold) — harmless
  // on the one caller (the empty-category placeholder) that isn't clickable itself.
  function renderMoveButtons(moveCtx?: MoveContext) {
    return (
      !readOnly &&
      moveCtx && (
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
      )
    );
  }

  function renderEditCategoryButton(category: Category) {
    return (
      !readOnly &&
      onEditCategory && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEditCategory(category);
          }}
        >
          Edit
        </button>
      )
    );
  }

  // A category with no envelope at all still belongs in its usual spot in the list
  // (not hidden, not shunted elsewhere) — just with nothing to show but that it's
  // empty. Still editable/deletable here (via onEditCategory) — an empty category is
  // exactly when a user is most likely to want to remove it.
  function renderNoEnvelopeRow(category: Category, moveCtx?: MoveContext) {
    if (categoryEditForm && category.id === editingCategoryId) {
      return (
        <div className="envelope-row envelope-card envelope-row-editing" key={category.id}>
          {categoryEditForm}
        </div>
      );
    }
    return (
      <div className={`envelope-row${readOnly ? '' : ' envelope-card'}`} key={category.id}>
        <div className="top-line">
          <span className="cat-name">
            {category.name}
            <span className="badge">no envelopes in this category yet</span>
          </span>
          <span className="actions">
            {renderMoveButtons(moveCtx)}
            {renderEditCategoryButton(category)}
          </span>
        </div>
      </div>
    );
  }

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
    // No budgeted amount and not a savings goal — this envelope exists purely to track
    // spending, not to measure it against a target. A $0 denominator would otherwise
    // read as "100%+ over budget" the moment anything is spent, which isn't meant.
    const isUnbudgeted = !target && envelope.budgeted === 0;
    const actions = !readOnly && onEdit && (
      <span className="actions">
        <button type="button" onClick={() => onEdit(envelope)}>
          Edit
        </button>
        <button type="button" onClick={() => setPendingDelete({ id: envelope.id, label: envelope.name })}>
          Delete
        </button>
      </span>
    );

    if (isUnbudgeted) {
      return (
        <div className={`envelope-row${readOnly ? '' : ' envelope-card'}`} key={envelope.id}>
          <div className="top-line">
            <span className="cat-name">
              <Link to={`/envelopes/${envelope.seriesId}`}>{envelope.name}</Link>
              <span className="badge">no budget set</span>
              <Sparkline values={spentHistoryBySeriesId.get(envelope.seriesId) ?? []} />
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
            <Link to={`/envelopes/${envelope.seriesId}`}>{envelope.name}</Link>
            {target?.recurs === 'yearly' && <span className="badge">yearly: ${target.amount.toFixed(2)}/yr</span>}
            {target && !target.recurs && <span className="badge">goal: ${target.amount.toFixed(2)}</span>}
            {rolloverIn < 0 && <span className="badge badge-warn">debt: {money(rolloverIn)}</span>}
            {goalProgress !== null && <span className="badge">{Math.round(goalProgress * 100)}% there</span>}
            <Sparkline values={spentHistoryBySeriesId.get(envelope.seriesId) ?? []} />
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

  interface ChildUnit {
    category: Category;
    envelopes: EnvelopeComputed[];
  }

  interface EnvelopeGroupUnit {
    id: string;
    name: string;
    envelopes: EnvelopeComputed[];
    children: ChildUnit[];
  }

  function sortedByName(entries: EnvelopeComputed[]): EnvelopeComputed[] {
    return entries.slice().sort((a, b) => a.envelope.name.localeCompare(b.envelope.name));
  }

  function renderGroupSummary(unit: EnvelopeGroupUnit, expanded: boolean, moveCtx?: MoveContext) {
    const category = categoryById.get(unit.id);
    if (category && categoryEditForm && category.id === editingCategoryId) {
      return <div className="envelope-row envelope-card envelope-row-editing">{categoryEditForm}</div>;
    }

    const members = [...unit.envelopes, ...unit.children.flatMap((c) => c.envelopes)];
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
            {renderMoveButtons(moveCtx)}
            {category && renderEditCategoryButton(category)}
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

  // Driven by every category that exists, not just ones with an envelope this period
  // — a category with nothing budgeted yet still belongs in its usual spot (see
  // renderNoEnvelopeRow). A category can hold any number of envelopes now; grouping
  // itself is organizational only, each envelope's own budget/rollover/spend math is
  // untouched — only the grouping and a rollup total are computed here, at render
  // time (never stored).
  const computedByCategoryId = new Map<string, EnvelopeComputed[]>();
  for (const c of computed) {
    const bucket = computedByCategoryId.get(c.envelope.categoryId);
    if (bucket) bucket.push(c);
    else computedByCategoryId.set(c.envelope.categoryId, [c]);
  }

  const byParentId = new Map<string, Category[]>();
  for (const c of categories) {
    // A category can't be its own parent — ignore it as if unset rather than letting
    // a category (however it ended up self-referencing) nest inside itself.
    if (!c.parentCategoryId || c.parentCategoryId === c.id) continue;
    const bucket = byParentId.get(c.parentCategoryId);
    if (bucket) bucket.push(c);
    else byParentId.set(c.parentCategoryId, [c]);
  }
  const topLevelCategories = categories.filter((c) => !c.parentCategoryId);

  // Top-level groups and ungrouped envelopes share one sibling scope (moved relative
  // to each other); each group's children form their own separate scope.
  const units: EnvelopeGroupUnit[] = topLevelCategories
    .map((cat) => ({
      id: cat.id,
      name: cat.name,
      envelopes: sortedByName(computedByCategoryId.get(cat.id) ?? []),
      children: (byParentId.get(cat.id) ?? [])
        .slice()
        .sort(compareBySortOrder)
        .map((childCat) => ({ category: childCat, envelopes: sortedByName(computedByCategoryId.get(childCat.id) ?? []) })),
    }))
    .sort((a, b) => compareBySortOrder(categoryById.get(a.id), categoryById.get(b.id)));

  const topLevelOrderedIds = units.map((u) => u.id);

  async function moveTopLevel(categoryId: string, direction: 'up' | 'down') {
    await moveCategoryInOrder(db, categoryId, direction, topLevelOrderedIds);
  }

  async function moveChild(categoryId: string, direction: 'up' | 'down', siblingIds: string[]) {
    await moveCategoryInOrder(db, categoryId, direction, siblingIds);
  }

  // The category is always named here — even with exactly one envelope inside it —
  // so which category an envelope belongs to is never invisible. Only a genuinely
  // empty category (no envelopes at all) skips straight to the placeholder row.
  function renderCategoryEnvelopes(category: Category, envelopes: EnvelopeComputed[], moveCtx?: MoveContext) {
    if (envelopes.length === 0) return renderNoEnvelopeRow(category, moveCtx);
    if (categoryEditForm && category.id === editingCategoryId) {
      return (
        <div>
          <div className="envelope-row envelope-card envelope-row-editing">{categoryEditForm}</div>
          <div className="envelope-group">
            {envelopes.map((c) => (
              <div key={c.envelope.id}>{renderRow(c)}</div>
            ))}
          </div>
        </div>
      );
    }
    // Same aggregate-spend treatment as an individual envelope row (amount + bar) —
    // just summed across every envelope in the category, so the category's own total
    // is visible at a glance without opening each envelope underneath it. The heading
    // itself is always shown and always named (that's the fix for "not grouped under
    // it"); only the envelope rows beneath it fold away, same as a category with
    // sub-categories already does — editing one of them forces this open regardless.
    const totalBudgeted = envelopes.reduce((sum, c) => sum + c.envelope.budgeted, 0);
    const totalSpent = envelopes.reduce((sum, c) => sum + c.spent, 0);
    const spendRatio = totalBudgeted > 0 ? totalSpent / totalBudgeted : totalSpent > 0 ? 1 : 0;
    const barRatio = Math.min(1, Math.max(0, spendRatio));
    const barColor = spendRatio > 1 ? 'var(--negative)' : 'var(--positive)';
    const expanded =
      expandedGroupIds.has(category.id) ||
      (editingEnvelopeId !== undefined && envelopes.some((c) => c.envelope.id === editingEnvelopeId));

    return (
      <div>
        <div
          className={`envelope-row${readOnly ? '' : ' envelope-card'} envelope-group-toggle`}
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          onClick={() => toggleGroup(category.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleGroup(category.id);
            }
          }}
        >
          <div className="top-line">
            <span className="cat-name">
              <span className="disclosure-caret" aria-hidden="true">
                {expanded ? '▾' : '▸'}
              </span>{' '}
              {category.name}
              <span className="badge">
                {envelopes.length} envelope{envelopes.length === 1 ? '' : 's'}
              </span>
              {renderMoveButtons(moveCtx)}
              {renderEditCategoryButton(category)}
            </span>
            <span className="tabular">
              {money(totalSpent)} / {money(totalBudgeted)}
            </span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${barRatio * 100}%`, background: barColor }} />
          </div>
        </div>
        {expanded && (
          <div className="envelope-group">
            {envelopes.map((c) => (
              <div key={c.envelope.id}>{renderRow(c)}</div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // The read-only dashboard embed (Overview) wants its original behavior preserved —
  // only categories with actual envelope data this period, nothing else — rather than
  // every category with "no envelopes" placeholders, which belongs on the full
  // Envelopes management page only.
  const visibleUnits = readOnly
    ? units
        .map((u) => ({ ...u, children: u.children.filter((c) => c.envelopes.length > 0) }))
        .filter((u) => u.envelopes.length > 0 || u.children.length > 0)
    : units;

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
      {visibleUnits.length === 0 && readOnly && <p>No envelopes for this period yet.</p>}
      {visibleUnits.map((unit, index) => {
        const topLevelMoveCtx: MoveContext = {
          onMoveUp: index > 0 ? () => moveTopLevel(unit.id, 'up') : undefined,
          onMoveDown: index < units.length - 1 ? () => moveTopLevel(unit.id, 'down') : undefined,
        };

        // A category with no sub-categories of its own renders its own foldable
        // heading (renderCategoryEnvelopes handles the toggle itself). A category
        // that groups other categories instead gets the combined group header below,
        // whose own fold covers its children too — each child then folds
        // independently within that, via the same renderCategoryEnvelopes.
        if (unit.children.length === 0) {
          const category = categoryById.get(unit.id);
          return (
            <div key={unit.id}>{category && renderCategoryEnvelopes(category, unit.envelopes, topLevelMoveCtx)}</div>
          );
        }

        // Editing a member of a collapsed group — an envelope, this category itself,
        // or one of its children — forces it open, so the inline edit form is never
        // hidden behind the toggle.
        const editingWithinGroup =
          (editingEnvelopeId !== undefined &&
            (unit.envelopes.some((c) => c.envelope.id === editingEnvelopeId) ||
              unit.children.some((c) => c.envelopes.some((e) => e.envelope.id === editingEnvelopeId)))) ||
          (editingCategoryId !== undefined &&
            (editingCategoryId === unit.id || unit.children.some((c) => c.category.id === editingCategoryId)));
        const expanded = expandedGroupIds.has(unit.id) || editingWithinGroup;
        const childIds = unit.children.map((c) => c.category.id);

        return (
          <div key={unit.id}>
            {renderGroupSummary(unit, expanded, topLevelMoveCtx)}
            {/* The group's own envelopes sit outside the indented block below — they
                belong directly to this category, not to one of its children. A plain
                hint stands in when there are none (not the full category-name
                placeholder row — the group header right above already names and
                edits this same category, so repeating both here would just look like
                a second, confusing copy of the same row). */}
            {expanded && unit.envelopes.length === 0 && (
              <p className="hint">No envelopes directly in {unit.name} — only in its sub-categories.</p>
            )}
            {expanded && unit.envelopes.length > 0 && (
              <div className="envelope-group">
                {unit.envelopes.map((c) => (
                  <div key={c.envelope.id}>{renderRow(c)}</div>
                ))}
              </div>
            )}
            {expanded && unit.children.length > 0 && (
              <div className="envelope-group">
                {unit.children.map((child, childIndex) => (
                  <div className="envelope-child" key={child.category.id}>
                    {renderCategoryEnvelopes(child.category, child.envelopes, {
                      onMoveUp: childIndex > 0 ? () => moveChild(child.category.id, 'up', childIds) : undefined,
                      onMoveDown:
                        childIndex < unit.children.length - 1
                          ? () => moveChild(child.category.id, 'down', childIds)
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
