export type WithdrawalStrategy = 'preserve-capital' | 'spend-down' | 'custom';

export interface Scenario {
  id: string;
  name: string;
  withdrawalStrategy: WithdrawalStrategy;
  customWithdrawalRate?: number;
  retirementDate?: string;
  /** Manual display order (see moveScenarioInOrder) — unset until the user first reorders, falls back to name order until then. */
  sortOrder?: number;
}
