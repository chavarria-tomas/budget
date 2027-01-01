import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import {
  CategoryInUseError,
  createCategory,
  deleteCategory,
  describeCategoryUsage,
  findCategoryByName,
  renameCategory,
  type CategoryUsage,
} from './api';
import type { Category } from './types';
import ConfirmDialog from '../../ui/ConfirmDialog';

interface CategoryFormProps {
  /** Omit to create a brand-new category instead of editing this one. */
  category?: Category;
  /** What references this category (by id) — see categoryUsage. Delete is blocked, with a reason shown, when present. Meaningless (and unused) in create mode. */
  usage?: CategoryUsage;
  onDone: () => void;
}

/**
 * Creates a category, or renames one / deletes it — entirely independent of any
 * envelope either way. Categories are a distinct, deliberately created thing here,
 * not something that springs into existence by typing a new name while budgeting an
 * envelope — that's why this is the only place a category gets created, edited, or
 * removed. Categories are flat — one level only, no sub-categories.
 */
export default function CategoryForm({ category, usage, onDone }: CategoryFormProps) {
  const [name, setName] = useState(category?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const deleteReason = usage ? describeCategoryUsage(usage) : undefined;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Category name is required.');
      return;
    }

    if (!category) {
      const collision = await findCategoryByName(db, name);
      if (collision) {
        setError(`"${name.trim()}" already exists.`);
        return;
      }
      await createCategory(db, name);
      onDone();
      return;
    }

    if (name.trim() !== category.name.trim()) {
      const collision = await findCategoryByName(db, name);
      if (collision && collision.id !== category.id) {
        setError(`"${name.trim()}" is already a different category — merging isn't supported yet.`);
        return;
      }
      await renameCategory(db, category.id, name);
    }
    onDone();
  }

  async function handleDelete() {
    if (!category) return;
    setConfirmingDelete(false);
    try {
      await deleteCategory(db, category.id);
      onDone();
    } catch (err) {
      setError(err instanceof CategoryInUseError ? err.message : 'Could not delete this category.');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="envelope-form">
      {category && (
        <ConfirmDialog
          open={confirmingDelete}
          message={`Delete the category "${category.name}"? This can't be undone.`}
          onConfirm={() => void handleDelete()}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}

      <div className="field-row">
        <label htmlFor="cat-name">Category name</label>
        <input id="cat-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">{category ? 'Save changes' : 'Create category'}</button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        {category && (
          <button
            type="button"
            disabled={deleteReason !== undefined}
            title={deleteReason ? `In use by ${deleteReason} — can't delete` : undefined}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete category
          </button>
        )}
      </div>
      {/* A hover title alone isn't discoverable on a touch device — this is a PWA
          meant to work on mobile, so the reason also shows up visibly whenever a
          delete is blocked. */}
      {deleteReason && <p className="hint">In use by {deleteReason} — can't delete</p>}
    </form>
  );
}
