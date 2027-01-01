import type { BudgetDB } from '../../../core/db/schema';
import { appendEvent } from '../../../core/events/append';
import type { Scenario, ScenarioSpendMode } from './types';

export interface ScenarioInput {
  name: string;
  spendMode?: ScenarioSpendMode;
  annualSpend?: number;
  withdrawalRate?: number;
  endDate?: string;
  assumedAnnualReturn?: number;
  returnVolatility?: number;
}

export async function upsertScenario(db: BudgetDB, id: string | undefined, input: ScenarioInput): Promise<void> {
  const scenarioId = id ?? crypto.randomUUID();
  // sortOrder isn't a form field — carry it forward from the existing row so editing a
  // scenario never wipes out a manual reorder (see moveScenarioInOrder).
  const existing = id ? await db.scenarios.get(id) : undefined;
  const payload: Scenario = {
    id: scenarioId,
    name: input.name,
    spendMode: input.spendMode,
    annualSpend: input.annualSpend,
    withdrawalRate: input.withdrawalRate,
    endDate: input.endDate,
    assumedAnnualReturn: input.assumedAnnualReturn,
    returnVolatility: input.returnVolatility,
    sortOrder: existing?.sortOrder,
  };
  await appendEvent(db, 'scenario', scenarioId, id ? 'update' : 'create', payload);
}

export async function deleteScenario(db: BudgetDB, id: string): Promise<void> {
  await appendEvent(db, 'scenario', id, 'delete', {});
}

/**
 * Moves a scenario one step up/down among every other scenario — and persists
 * sortOrder = index for every scenario in `siblingIdsInOrder`. That list is always the
 * order currently on screen (alphabetical fallback or already-custom), so this
 * self-initializes a full manual order the first time scenarios are reordered, rather
 * than requiring a separate one-time migration. Mirrors moveCategoryInOrder.
 */
export async function moveScenarioInOrder(
  db: BudgetDB,
  scenarioId: string,
  direction: 'up' | 'down',
  siblingIdsInOrder: string[],
): Promise<void> {
  const index = siblingIdsInOrder.indexOf(scenarioId);
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (index === -1 || swapWith < 0 || swapWith >= siblingIdsInOrder.length) return;
  const reordered = [...siblingIdsInOrder];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  await Promise.all(
    reordered.map(async (scenarioId, i) => {
      const current = await db.scenarios.get(scenarioId);
      if (current) await appendEvent(db, 'scenario', scenarioId, 'update', { ...current, sortOrder: i });
    }),
  );
}
