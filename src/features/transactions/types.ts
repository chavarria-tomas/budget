export interface TransactionSplit {
  categoryId: string;
  amountOriginal: number;
  amountUsd: number | null;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: string; // ISO yyyy-mm-dd — display/sort only, never used for sync ordering
  payee?: string;
  notes?: string;
  splits: TransactionSplit[]; // sum(splits.amountOriginal) === amountOriginal
  amountOriginal: number;
  currency: string; // ISO 4217
  amountUsd: number | null; // null while fxStatus === 'pending'
  fxStatus: 'resolved' | 'pending' | 'original-only';
  isTransfer: boolean;
  transferAccountId?: string;
  recurringRuleId?: string;
  needsConfirmation: boolean;
}
