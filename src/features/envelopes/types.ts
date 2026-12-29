// rolloverIn/rolloverOut/spent/remaining are deliberately NOT stored here — they're
// derived at read time (see rollover.ts) by walking the chain of prior periods for a
// category. Storing them would mean cascading event writes any time a past budget
// changed; deriving them keeps editing history simple and always consistent.
export interface Envelope {
  id: string;
  categoryId: string;
  period: string; // 'YYYY-MM'
  budgeted: number; // USD
  // `recurs: 'yearly'` makes this a recurring annual goal (e.g. "Christmas gifts,
  // $1200/yr") rather than a one-time sinking fund — `amount` is the yearly total,
  // and the rollover chain resets to 0 at each year boundary instead of carrying
  // forward indefinitely. `targetDate` is only meaningful for a one-time goal.
  savingsTarget?: { amount: number; targetDate?: string; recurs?: 'yearly' };
}
