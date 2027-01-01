import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../core/db';
import { listEnvelopeSeries } from './api';

interface EnvelopePickerProps {
  value: string;
  onChange: (name: string) => void;
  id?: string;
  /** Names to surface first in the suggestion list (e.g. this period's envelopes). */
  priorityNames?: string[];
}

const MAX_SUGGESTIONS = 20;

/**
 * Free text with a custom-rendered suggestion dropdown — never auto-creates
 * anything, same as before. A typed name that matches no existing envelope series
 * falls back to Uncategorized at submit time (see callers): a transaction/recurring
 * rule always resolves to a specific envelope, never a bare category.
 *
 * This used to be a native `<input list>` + `<datalist>` pair. That's gone: iOS
 * Safari (and WebKit generally) barely renders `<datalist>` suggestions at all, so on
 * mobile the "typeahead" was effectively invisible — a plain text field with no
 * visible way to pick an existing envelope. Rendering the dropdown ourselves works
 * the same everywhere.
 */
export default function EnvelopePicker({ value, onChange, id, priorityNames }: EnvelopePickerProps) {
  const allNames = useLiveQuery(
    () =>
      listEnvelopeSeries(db).then((series) =>
        series.map((e) => e.name).sort((a, b) => (a ?? '').localeCompare(b ?? '')),
      ),
    [],
    [],
  );
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const orderedNames =
    priorityNames && priorityNames.length > 0
      ? [...priorityNames, ...allNames.filter((name) => !priorityNames.includes(name))]
      : allNames;

  const query = value.trim().toLowerCase();
  // Drop an exact match from its own suggestion list — once you've typed precisely
  // what you meant, a dropdown offering only that same text back tells you nothing.
  const suggestions = (query ? orderedNames.filter((name) => name.toLowerCase().includes(query)) : orderedNames)
    .filter((name) => name.toLowerCase() !== query)
    .slice(0, MAX_SUGGESTIONS);

  return (
    <div className="envelope-picker" ref={containerRef}>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        placeholder="Pick an envelope"
        autoComplete="off"
        role="combobox"
        aria-expanded={open && suggestions.length > 0}
        aria-autocomplete="list"
      />
      {open && suggestions.length > 0 && (
        <ul className="envelope-picker-suggestions" role="listbox">
          {suggestions.map((name) => (
            <li key={name}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                // preventDefault keeps the input from blurring before this click
                // registers — without it, the outside-click handler above (or a
                // plain blur) would close the list first and swallow the tap.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(name);
                  setOpen(false);
                }}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
