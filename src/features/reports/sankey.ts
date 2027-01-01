import type { Transaction } from '../transactions/types';

export interface SankeyData {
  nodes: { id: string }[];
  links: { source: string; target: string; value: number }[];
}

// Keeps the diagram within the categorical palette's soft cap (5-6 series) — past
// that, per the dataviz skill, fold the tail into "Other" rather than generate more hues.
const MAX_CATEGORY_NODES = 5;

// transferNetByAccount convention: negative = net money LEFT Debit for that account
// (contributions dominate), positive = net money CAME INTO Debit (sales dominate).

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Income -> Debit -> {categories, transfers}. Transfers are netted per account so the
 * diagram stays a DAG (no Debit<->Stocks cycle) — only the dominant direction's net
 * flow is shown if a period had both contributions and a sale.
 */
export function computeCategoryFlowSankey(
  transactions: Transaction[],
  categoryNameById: Map<string, string>,
  accountNameById: Map<string, string>,
  categoryIdBySeriesId: Map<string, string>,
): SankeyData {
  let income = 0;
  const expenseByCategory = new Map<string, number>();
  const transferNetByAccount = new Map<string, number>();

  for (const tx of transactions) {
    const amount = tx.amountUsd ?? 0;
    if (amount === 0) continue;

    if (tx.isTransfer) {
      if (!tx.transferAccountId) continue;
      transferNetByAccount.set(
        tx.transferAccountId,
        (transferNetByAccount.get(tx.transferAccountId) ?? 0) + amount,
      );
      continue;
    }

    if (amount > 0) {
      income += amount;
    } else {
      for (const split of tx.splits) {
        const spend = -(split.amountUsd ?? 0);
        if (spend <= 0) continue;
        const categoryId = categoryIdBySeriesId.get(split.envelopeId);
        if (!categoryId) continue;
        expenseByCategory.set(categoryId, (expenseByCategory.get(categoryId) ?? 0) + spend);
      }
    }
  }

  const sortedCategories = [...expenseByCategory.entries()].sort((a, b) => b[1] - a[1]);
  const topCategories = sortedCategories.slice(0, MAX_CATEGORY_NODES);
  const otherTotal = sortedCategories.slice(MAX_CATEGORY_NODES).reduce((sum, [, v]) => sum + v, 0);

  const nodeIds = new Set<string>();
  const links: SankeyData['links'] = [];

  if (income > 0) {
    nodeIds.add('Income');
    nodeIds.add('Debit');
    links.push({ source: 'Income', target: 'Debit', value: round2(income) });
  }

  for (const [categoryId, value] of topCategories) {
    const name = categoryNameById.get(categoryId) ?? 'Unknown';
    nodeIds.add('Debit');
    nodeIds.add(name);
    links.push({ source: 'Debit', target: name, value: round2(value) });
  }
  if (otherTotal > 0) {
    nodeIds.add('Debit');
    nodeIds.add('Other');
    links.push({ source: 'Debit', target: 'Other', value: round2(otherTotal) });
  }

  for (const [accountId, net] of transferNetByAccount) {
    if (net === 0) continue;
    const name = accountNameById.get(accountId) ?? 'Unknown';
    nodeIds.add('Debit');
    nodeIds.add(name);
    if (net < 0) {
      links.push({ source: 'Debit', target: name, value: round2(-net) });
    } else {
      links.push({ source: name, target: 'Debit', value: round2(net) });
    }
  }

  return {
    nodes: [...nodeIds].map((id) => ({ id })),
    links: links.filter((l) => l.value > 0),
  };
}
