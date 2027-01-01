import type { Envelope } from '../envelopes/types';
import type { TreemapNode } from './treemap';

/**
 * How budgeted dollars (not actual spend) are split across envelopes, summed over
 * whatever rows the caller passes in (already period-filtered). Reuses TreemapNode so
 * the existing SpendingTreemap component can render this without a new chart type.
 */
export function computeBudgetAllocation(envelopesInRange: Envelope[]): TreemapNode[] {
  const totals = new Map<string, TreemapNode>();
  for (const envelope of envelopesInRange) {
    const seriesId = envelope.seriesId ?? envelope.id;
    const existing = totals.get(seriesId);
    if (existing) existing.value += envelope.budgeted;
    else totals.set(seriesId, { name: envelope.name, value: envelope.budgeted });
  }

  return [...totals.values()].filter((row) => row.value > 0).sort((a, b) => b.value - a.value);
}
