import { useState, type ReactNode } from 'react';
import { db } from '../../core/db';
import { CategoryInUseError, deleteCategory, describeCategoryUsage, moveCategoryInOrder, type CategoryUsage } from './api';
import type { Category } from './types';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface MoveContext {
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

// Same fallback as EnvelopeList's sibling ordering — unset until the user first
// reorders, alphabetical until then.
function compareBySortOrder(a: Category, b: Category): number {
  const oa = a.sortOrder;
  const ob = b.sortOrder;
  if (oa !== undefined && ob !== undefined) return oa - ob;
  if (oa !== undefined) return -1;
  if (ob !== undefined) return 1;
  return a.name.localeCompare(b.name);
}

interface CategoryListProps {
  categories: Category[];
  /** What references each category (by id) — see categoryUsage. Delete is blocked, with a reason shown, for any category present here. */
  usageById: Map<string, CategoryUsage>;
  onEdit: (category: Category) => void;
  editingCategoryId?: string;
  editForm?: ReactNode;
}

/**
 * Every category that exists, period-independent — unlike EnvelopeList, which only
 * ever shows a category that has an envelope (its own, or a child's) for the period
 * currently in view. This is the only place a bare category with neither shows up at
 * all, and the only place any category can be deleted outright.
 */
export default function CategoryList({ categories, usageById, onEdit, editingCategoryId, editForm }: CategoryListProps) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);

  async function confirmDelete() {
    if (!pendingDelete) return;
    const { id } = pendingDelete;
    setPendingDelete(undefined);
    try {
      await deleteCategory(db, id);
      setDeleteError(undefined);
    } catch (err) {
      // Surfaced rather than swallowed — without this, a failed delete (e.g. the
      // category turned out to still be referenced by something the UI's own
      // usage map hadn't caught up to yet) would close the confirm dialog exactly
      // like a successful one, leaving the row still there with no explanation.
      setDeleteError(err instanceof CategoryInUseError ? err.message : 'Could not delete this category.');
    }
  }

  if (categories.length === 0) {
    return <p className="hint">No categories yet.</p>;
  }

  const byParentId = new Map<string, Category[]>();
  for (const c of categories) {
    if (!c.parentCategoryId || c.parentCategoryId === c.id) continue;
    const bucket = byParentId.get(c.parentCategoryId);
    if (bucket) bucket.push(c);
    else byParentId.set(c.parentCategoryId, [c]);
  }
  const topLevel = categories.filter((c) => !c.parentCategoryId).sort(compareBySortOrder);
  const topLevelIds = topLevel.map((c) => c.id);

  async function moveTopLevel(id: string, direction: 'up' | 'down') {
    await moveCategoryInOrder(db, id, direction, topLevelIds);
  }
  async function moveChild(id: string, direction: 'up' | 'down', siblingIds: string[]) {
    await moveCategoryInOrder(db, id, direction, siblingIds);
  }

  function renderRow(category: Category, moveCtx: MoveContext) {
    if (editForm && category.id === editingCategoryId) {
      return (
        <div className="envelope-row envelope-card envelope-row-editing" key={category.id}>
          {editForm}
        </div>
      );
    }
    const usage = usageById.get(category.id);
    const reason = usage ? describeCategoryUsage(usage) : undefined;
    return (
      <div className="envelope-row envelope-card" key={category.id}>
        <div className="top-line">
          <span className="cat-name">{category.name}</span>
          <span className="actions">
            <span className="move-buttons">
              <button type="button" aria-label="Move up" disabled={!moveCtx.onMoveUp} onClick={moveCtx.onMoveUp}>
                ▲
              </button>
              <button type="button" aria-label="Move down" disabled={!moveCtx.onMoveDown} onClick={moveCtx.onMoveDown}>
                ▼
              </button>
            </span>
            <button type="button" onClick={() => onEdit(category)}>
              Edit
            </button>
            <button
              type="button"
              disabled={reason !== undefined}
              title={reason ? `In use by ${reason} — can't delete` : undefined}
              onClick={() => setPendingDelete({ id: category.id, name: category.name })}
            >
              Delete
            </button>
          </span>
        </div>
        {/* A hover title alone isn't discoverable on a touch device — this is a PWA
            meant to work on mobile, so the reason also shows up visibly whenever a
            delete is blocked. */}
        {reason && <div className="sub hint">In use by {reason} — can't delete</div>}
      </div>
    );
  }

  return (
    <div>
      <ConfirmDialog
        open={pendingDelete !== undefined}
        message={`Delete the category "${pendingDelete?.name}"? This can't be undone.`}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(undefined)}
      />
      {deleteError && <p className="form-error">{deleteError}</p>}
      {topLevel.map((category, index) => {
        const children = (byParentId.get(category.id) ?? []).slice().sort(compareBySortOrder);
        const childIds = children.map((c) => c.id);
        return (
          <div key={category.id}>
            {renderRow(category, {
              onMoveUp: index > 0 ? () => moveTopLevel(category.id, 'up') : undefined,
              onMoveDown: index < topLevel.length - 1 ? () => moveTopLevel(category.id, 'down') : undefined,
            })}
            {children.length > 0 && (
              <div className="envelope-group">
                {children.map((child, childIndex) => (
                  <div className="envelope-child" key={child.id}>
                    {renderRow(child, {
                      onMoveUp: childIndex > 0 ? () => moveChild(child.id, 'up', childIds) : undefined,
                      onMoveDown:
                        childIndex < children.length - 1 ? () => moveChild(child.id, 'down', childIds) : undefined,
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
