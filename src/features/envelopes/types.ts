// rolloverIn/rolloverOut/spent/remaining are deliberately NOT stored here — they're
// derived at read time (see rollover.ts) by walking the chain of prior periods for a
// category. Storing them would mean cascading event writes any time a past budget
// changed; deriving them keeps editing history simple and always consistent.
export interface Envelope {
  id: string;
  categoryId: string;
  period: string; // 'YYYY-MM'
  budgeted: number; // USD
  savingsTarget?: { amount: number; targetDate?: string };
}
