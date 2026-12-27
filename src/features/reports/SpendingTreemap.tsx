import { ResponsiveTreeMap } from '@nivo/treemap';
import { SEQUENTIAL, CHROME, nivoTheme } from './palette';
import type { TreemapNode } from './treemap';

interface SpendingTreemapProps {
  data: TreemapNode[];
}

export default function SpendingTreemap({ data }: SpendingTreemapProps) {
  if (data.length === 0) {
    return <p>No spending recorded for this range.</p>;
  }

  const maxValue = Math.max(...data.map((d) => d.value));

  function colorFor(value: number): string {
    const ratio = maxValue === 0 ? 0 : value / maxValue;
    const index = Math.min(SEQUENTIAL.length - 1, Math.floor(ratio * (SEQUENTIAL.length - 1)));
    return SEQUENTIAL[index];
  }

  const root = { name: 'Spending', children: data.map((d) => ({ name: d.name, value: d.value })) };

  return (
    <div style={{ height: 360 }}>
      <ResponsiveTreeMap
        data={root}
        theme={nivoTheme()}
        identity="name"
        value="value"
        valueFormat={(v) => `$${Number(v).toLocaleString()}`}
        leavesOnly
        colors={(node) => colorFor((node.data as TreemapNode).value ?? 0)}
        borderWidth={2}
        borderColor={CHROME.surface}
        label={(node) => node.id}
        labelSkipSize={28}
        labelTextColor={CHROME.primaryInk}
        animate={false}
      />
    </div>
  );
}
