import { ResponsiveBar } from '@nivo/bar';
import { CATEGORICAL, nivoTheme } from './palette';
import type { MonthlyTotal } from './monthlyTotals';

interface IncomeVsSpendingChartProps {
  data: MonthlyTotal[];
}

export default function IncomeVsSpendingChart({ data }: IncomeVsSpendingChartProps) {
  if (data.every((d) => d.income === 0 && d.spend === 0)) {
    return <p>No income or spending recorded yet over this window.</p>;
  }

  return (
    <div style={{ height: 320 }}>
      <ResponsiveBar
        data={data}
        keys={['income', 'spend']}
        indexBy="label"
        theme={nivoTheme()}
        colors={[CATEGORICAL[0], CATEGORICAL[1]]}
        groupMode="grouped"
        margin={{ top: 20, right: 110, bottom: 60, left: 70 }}
        padding={0.25}
        innerPadding={2}
        axisBottom={{ tickRotation: -40 }}
        axisLeft={{ format: (v) => `$${Number(v).toLocaleString()}` }}
        valueFormat={(v) => `$${Number(v).toLocaleString()}`}
        borderRadius={3}
        enableGridX={false}
        enableLabel={false}
        animate={false}
        legends={[
          {
            dataFrom: 'keys',
            anchor: 'bottom-right',
            direction: 'column',
            translateX: 100,
            itemWidth: 80,
            itemHeight: 20,
            symbolSize: 10,
          },
        ]}
      />
    </div>
  );
}
