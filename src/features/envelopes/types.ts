// rolloverIn/rolloverOut/spent/remaining are deliberately NOT stored here — they're
// derived at read time (see rollover.ts) by walking the chain of prior periods for a
// category. Storing them would mean cascading event writes any time a past budget
// changed; deriving them keeps editing history simple and always consistent.
export interface Envelope {
  id: string;
  // Stable across periods/copies, unlike `id` — equals `id` when a series is first
  // created, then carried forward unchanged by copyEnvelopesToPeriod and by editing.
  // This is what rollover chaining and transaction attribution key on, since a
  // category can hold 0-N envelopes and `categoryId` alone no longer identifies one.
  seriesId: string;
  // Free text, independent of the category's name — a category is purely an
  // organizational folder and can hold many named envelopes (e.g. "Home" containing
  // both "Rent" and "Utilities").
  name: string;
  categoryId: string;
  period: string; // 'YYYY-MM'
  budgeted: number; // USD-converted — this is what rollover math/comparisons use, always
  // Original-currency/USD split, same shape as Transaction. Optional so old envelope
  // records (pre-dating this field) still read fine — treat a missing currency as USD
  // with budgetedOriginal === budgeted. The rate is resolved as of the period's first
  // day (not "now"), so it stays locked for the whole month regardless of when within
  // the month the envelope is actually edited.
  currency?: string;
  budgetedOriginal?: number;
  fxStatus?: 'resolved' | 'pending' | 'original-only';
  // `recurs: 'yearly'` makes this a recurring annual goal (e.g. "Christmas gifts,
  // $1200/yr") rather than a one-time sinking fund — `amount` is the yearly total,
  // and the rollover chain resets to 0 at each year boundary instead of carrying
  // forward indefinitely. `targetDate` is only meaningful for a one-time goal.
  savingsTarget?: { amount: number; targetDate?: string; recurs?: 'yearly' };
}
