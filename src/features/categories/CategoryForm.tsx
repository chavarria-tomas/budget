import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { findCategoryByName, renameCategory, updateCategory } from './api';
import type { Category } from './types';

interface CategoryFormProps {
  category: Category;
  categories: Category[];
  onDone: () => void;
}

/**
 * Renames a category and/or changes its parent, independent of any envelope — needed
 * for a category that's purely a grouping container (a parent with children but no
 * budget of its own for the current period), which has no envelope row to attach an
 * edit form to otherwise.
 */
export default function CategoryForm({ category, categories, onDone }: CategoryFormProps) {
  const [name, setName] = useState(category.name);
  // If the stored parent is somehow the category's own id (a previously-created
  // self-reference), treat it as unset rather than carrying the corruption forward.
  const [parentCategoryId, setParentCategoryId] = useState(
    category.parentCategoryId && category.parentCategoryId !== category.id ? category.parentCategoryId : '',
  );
  const [error, setError] = useState<string | null>(null);

  // Same one-level-deep rules as EnvelopeForm's "Group under" field.
  const eligibleParents = categories.filter((c) => c.id !== category.id && !c.parentCategoryId);
  const hasChildren = categories.some((c) => c.parentCategoryId === category.id);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Category name is required.');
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
    await updateCategory(db, category.id, { parentCategoryId: parentCategoryId || undefined });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="envelope-form">
      <div className="field-row">
        <label htmlFor="cat-name">Category name</label>
        <input id="cat-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>

      {eligibleParents.length > 0 && !hasChildren && (
        <div className="field-row">
          <label htmlFor="cat-parent">Group under</label>
          <select id="cat-parent" value={parentCategoryId} onChange={(e) => setParentCategoryId(e.target.value)}>
            <option value="">(none — top level)</option>
            {eligibleParents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && <p className="form-error">{error}</p>}

      <div className="field-row">
        <button type="submit">Save changes</button>
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
