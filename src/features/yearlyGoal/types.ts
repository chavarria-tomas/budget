export interface YearlyGoal {
  id: string;
  year: string; // 'YYYY' — one goal per calendar year
  targetAmountOriginal: number;
  currency: string; // ISO 4217 — same original-currency/USD split as Transaction
  targetAmountUsd: number | null; // null while fxStatus === 'pending'; this is what comparisons/warnings use
  fxStatus: 'resolved' | 'pending' | 'original-only';
}
