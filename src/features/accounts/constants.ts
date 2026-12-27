// Fixed, well-known account ids — there are exactly three accounts, never user-created.
export const DEBIT_ACCOUNT_ID = 'account-debit';
export const STOCKS_ACCOUNT_ID = 'account-stocks';
export const ACCOUNT_401K_ID = 'account-401k';

export const FIXED_ACCOUNT_IDS = [DEBIT_ACCOUNT_ID, STOCKS_ACCOUNT_ID, ACCOUNT_401K_ID] as const;

export const ACCOUNT_TYPE_DISPLAY_ORDER = ['debit', 'stocks', '401k'] as const;
