export interface RecurringRule {
  id: string;
  accountId: string;
  payee?: string;
  categoryId: string;
  amountOriginal: number;
  currency: string;
  frequency: { unit: 'day' | 'week' | 'month' | 'year'; interval: number };
  nextDueDate: string;
  active: boolean;
  isTransfer?: boolean;
  transferAccountId?: string;
}
