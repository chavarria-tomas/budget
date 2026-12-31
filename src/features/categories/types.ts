export interface Category {
  id: string;
  name: string;
  // Organizational grouping only (one level deep) — a parent's envelope total on the
  // Envelopes page is the sum of its children's budgets, computed at render time.
  // Each child's own budget/rollover/spend math is completely unaffected by nesting.
  parentCategoryId?: string;
  // Manual display order within its sibling scope (top-level categories together;
  // children of the same parent together) — unset until the user first reorders,
  // falling back to alphabetical until then.
  sortOrder?: number;
}
