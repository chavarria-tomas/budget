import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { listEnvelopeSeries } from './api';
import { ENVELOPE_DATALIST_ID } from './EnvelopeDatalist';

interface EnvelopePickerProps {
  value: string;
  onChange: (name: string) => void;
  id?: string;
  /**
   * Names to surface first in the suggestion list (e.g. this period's envelopes) —
   * when provided, renders its own per-instance datalist instead of the shared global
   * one, since a single <input list> can only reference one datalist id and the
   * shared one has no notion of "this form's" priority order.
   */
  priorityNames?: string[];
}

/**
 * Free text with suggestions, same shape as the old CategoryPicker — but never
 * auto-creates anything. A typed name that matches no existing envelope series falls
 * back to Uncategorized at submit time (see callers): a transaction/recurring rule
 * always resolves to a specific envelope, never a bare category.
 */
export default function EnvelopePicker({ value, onChange, id, priorityNames }: EnvelopePickerProps) {
  const allNames = useLiveQuery(
    () => listEnvelopeSeries(db).then((series) => series.map((e) => e.name).sort((a, b) => a.localeCompare(b))),
    [],
    [],
  );

  if (priorityNames && priorityNames.length > 0) {
    const prioritySet = new Set(priorityNames);
    const rest = allNames.filter((name) => !prioritySet.has(name));
    const listId = `${id ?? 'envelope'}-priority-options`;
    return (
      <>
        <input
          id={id}
          list={listId}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Pick an envelope"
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
      list={ENVELOPE_DATALIST_ID}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Pick an envelope"
      autoComplete="off"
    />
  );
}
