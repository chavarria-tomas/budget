import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { CATEGORY_DATALIST_ID } from './CategoryDatalist';

interface CategoryPickerProps {
  value: string;
  onChange: (name: string) => void;
  id?: string;
  /**
   * Names to surface first in the suggestion list (e.g. this period's envelope
   * categories) — when provided, renders its own per-instance datalist instead of the
   * shared global one, since a single <input list> can only reference one datalist id
   * and the shared one has no notion of "this form's" priority order.
   */
  priorityNames?: string[];
}

export default function CategoryPicker({ value, onChange, id, priorityNames }: CategoryPickerProps) {
  const allNames = useLiveQuery(
    () => db.categories.orderBy('name').toArray().then((cats) => cats.map((c) => c.name)),
    [],
    [],
  );

  if (priorityNames && priorityNames.length > 0) {
    const prioritySet = new Set(priorityNames);
    const rest = allNames.filter((name) => !prioritySet.has(name));
    const listId = `${id ?? 'category'}-priority-options`;
    return (
      <>
        <input
          id={id}
          list={listId}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Pick existing or type a new category"
          autoComplete="off"
        />
        <datalist id={listId}>
          {[...priorityNames, ...rest].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </>
    );
  }

  return (
    <input
      id={id}
      list={CATEGORY_DATALIST_ID}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Pick existing or type a new category"
      autoComplete="off"
    />
  );
}
