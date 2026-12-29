import { EMPTY_FILTERS, hasActiveFilters, type TransactionFilterState } from './filterTransactions';

interface TransactionFiltersProps {
  value: TransactionFilterState;
  onChange: (next: TransactionFilterState) => void;
  categories: { id: string; name: string }[];
  tags: string[];
}

export default function TransactionFilters({ value, onChange, categories, tags }: TransactionFiltersProps) {
  function set<K extends keyof TransactionFilterState>(key: K, next: TransactionFilterState[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="filter-bar">
      <input
        type="text"
        className="filter-search"
        placeholder="Search payee, notes, or category"
        value={value.search}
        onChange={(e) => set('search', e.target.value)}
        aria-label="Search transactions"
      />
      <select value={value.categoryId} onChange={(e) => set('categoryId', e.target.value)} aria-label="Filter by category">
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {tags.length > 0 && (
        <select value={value.tag} onChange={(e) => set('tag', e.target.value)} aria-label="Filter by tag">
          <option value="">All tags</option>
          {tags.map((tag) => (
            <option key={tag} value={tag}>
              #{tag}
            </option>
          ))}
        </select>
      )}
      <input type="date" value={value.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} aria-label="From date" />
      <input type="date" value={value.dateTo} onChange={(e) => set('dateTo', e.target.value)} aria-label="To date" />
      <input
        type="number"
        step="0.01"
        placeholder="Min $"
        value={value.amountMin}
        onChange={(e) => set('amountMin', e.target.value)}
        className="split-amount-input"
        aria-label="Minimum amount"
      />
      <input
        type="number"
        step="0.01"
        placeholder="Max $"
        value={value.amountMax}
        onChange={(e) => set('amountMax', e.target.value)}
        className="split-amount-input"
        aria-label="Maximum amount"
      />
      {hasActiveFilters(value) && (
        <button type="button" onClick={() => onChange(EMPTY_FILTERS)}>
          Clear filters
        </button>
      )}
    </div>
  );
}
