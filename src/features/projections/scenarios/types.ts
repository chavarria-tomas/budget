export type WithdrawalStrategy = 'preserve-capital' | 'spend-down' | 'custom';

export interface Scenario {
  id: string;
  name: string;
  withdrawalStrategy: WithdrawalStrategy;
  customWithdrawalRate?: number;
  retirementDate?: string;
}
