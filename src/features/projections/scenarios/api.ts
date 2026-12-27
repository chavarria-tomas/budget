import type { BudgetDB } from '../../../core/db/schema';
import { appendEvent } from '../../../core/events/append';
import type { Scenario, WithdrawalStrategy } from './types';

export interface ScenarioInput {
  name: string;
  withdrawalStrategy: WithdrawalStrategy;
  customWithdrawalRate?: number;
  retirementDate?: string;
}

export async function upsertScenario(db: BudgetDB, id: string | undefined, input: ScenarioInput): Promise<void> {
  const scenarioId = id ?? crypto.randomUUID();
  const payload: Scenario = {
    id: scenarioId,
    name: input.name,
    withdrawalStrategy: input.withdrawalStrategy,
    customWithdrawalRate: input.withdrawalStrategy === 'custom' ? input.customWithdrawalRate : undefined,
    retirementDate: input.retirementDate,
  };
  await appendEvent(db, 'scenario', scenarioId, id ? 'update' : 'create', payload);
}

export async function deleteScenario(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'scenario', id, 'delete', {});
}
