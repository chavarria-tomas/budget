import { ResponsiveBar } from '@nivo/bar';
import { CATEGORICAL, nivoTheme } from './palette';
import type { BudgetVsActualRow } from './budgetVsActual';

interface SpendingVsBudgetChartProps {
  data: BudgetVsActualRow[];
}

export default function SpendingVsBudgetChart({ data }: SpendingVsBudgetChartProps) {
  if (data.length === 0) {
    return <p>No budgeted envelopes for this range.</p>;
  }

  return (
    <div style={{ height: 360 }}>
      <ResponsiveBar
        data={data}
        keys={['budgeted', 'spent']}
        indexBy="name"
        theme={nivoTheme()}
        colors={[CATEGORICAL[0], CATEGORICAL[1]]}
        groupMode="grouped"
        margin={{ top: 20, right: 120, bottom: 60, left: 70 }}
        padding={0.25}
        innerPadding={2}
        axisBottom={{ tickRotation: -30 }}
        axisLeft={{ format: (v) => `$${Number(v).toLocaleString()}` }}
        valueFormat={(v) => `$${Number(v).toLocaleString()}`}
        borderRadius={3}
        enableGridX={false}
        animate={false}
        legends={[
          {
            dataFrom: 'keys',
            anchor: 'bottom-right',
            direction: 'column',
            translateX: 110,
            itemWidth: 90,
            itemHeight: 20,
            symbolSize: 10,
          },
        ]}
      />
    </div>
  );
}
