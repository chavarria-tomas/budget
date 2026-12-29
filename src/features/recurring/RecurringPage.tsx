import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { getDefaultCurrency } from '../../core/settings/currencyPreference';
import RecurringForm from './RecurringForm';
import RecurringList from './RecurringList';
import UpcomingTimeline from './UpcomingTimeline';
import type { RecurringRule } from './types';

export default function RecurringPage() {
  const [editing, setEditing] = useState<RecurringRule | undefined>(undefined);
  const [showForm, setShowForm] = useState(false);

  const rules = useLiveQuery(() => db.recurringRules.toArray(), [], []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const categoryNameById = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const defaultCurrency = useLiveQuery(() => getDefaultCurrency(db), []);

  function handleEdit(rule: RecurringRule) {
    setEditing(rule);
    setShowForm(true);
  }

  function handleDone() {
    setEditing(undefined);
    setShowForm(false);
  }

  return (
    <div>
      <h1>Recurring</h1>

      <h2>Upcoming</h2>
      <UpcomingTimeline rules={rules ?? []} categoryNameById={categoryNameById} />

      <h2>Rules</h2>
      <RecurringList
        rules={rules ?? []}
        categoryNameById={categoryNameById}
        transactions={transactions ?? []}
        onEdit={handleEdit}
      />

      {showForm && defaultCurrency && (
        <RecurringForm
          editing={editing}
          editingCategoryName={editing ? categoryNameById.get(editing.categoryId) : undefined}
          onDone={handleDone}
          defaultCurrency={defaultCurrency}
        />
      )}
      {!showForm && (
        <button type="button" onClick={() => setShowForm(true)}>
          Add recurring rule
        </button>
      )}
    </div>
  );
}
