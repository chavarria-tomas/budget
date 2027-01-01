export interface TransactionSplit {
  // References an Envelope's seriesId, not a category directly — category (for
  // reports) is always derived via the envelope, never stored redundantly here.
  envelopeId: string;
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
  // Free-form, ad-hoc labels — a plain string array rather than a dedicated entity,
  // since tags are meant to be lightweight (no rename/management UI needed, unlike
  // categories which anchor budgets).
  tags?: string[];
}
