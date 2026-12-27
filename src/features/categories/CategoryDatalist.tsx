import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';

export const CATEGORY_DATALIST_ID = 'category-options';

/** Rendered once at the app shell — every CategoryPicker input references this by id. */
export default function CategoryDatalist() {
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), [], []);

  return (
    <datalist id={CATEGORY_DATALIST_ID}>
      {categories?.map((c) => <option key={c.id} value={c.name} />)}
    </datalist>
  );
}
