export interface Account {
  id: string;
  name: string;
  type: 'debit' | 'stocks' | '401k';
  currency: string;
}

export interface BalanceSnapshot {
  id: string;
  accountId: string;
  date: string;
  balanceUsd: number;
  balanceOriginal?: number;
  currency?: string;
}
