import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { listEnvelopeSeries } from './api';

export const ENVELOPE_DATALIST_ID = 'envelope-options';

/** Rendered once at the app shell — every EnvelopePicker input references this by id. */
export default function EnvelopeDatalist() {
  const series = useLiveQuery(() => listEnvelopeSeries(db), [], []);

  return (
    <datalist id={ENVELOPE_DATALIST_ID}>
      {series
        ?.slice()
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
        .map((e) => <option key={e.seriesId} value={e.name} />)}
    </datalist>
  );
}
