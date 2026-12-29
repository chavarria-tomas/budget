export interface Category {
  id: string;
  name: string;
  // Organizational grouping only (one level deep) — a parent's envelope total on the
  // Envelopes page is the sum of its children's budgets, computed at render time.
  // Each child's own budget/rollover/spend math is completely unaffected by nesting.
  parentCategoryId?: string;
}
