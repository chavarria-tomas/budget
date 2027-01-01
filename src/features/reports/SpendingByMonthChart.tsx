import { ResponsiveBar } from '@nivo/bar';
import { CATEGORICAL, nivoTheme } from './palette';
import type { MonthlyTotal } from './monthlyTotals';

interface SpendingByMonthChartProps {
  data: MonthlyTotal[];
}

export default function SpendingByMonthChart({ data }: SpendingByMonthChartProps) {
  if (data.every((d) => d.spend === 0)) {
    return <p>No spending recorded yet over this window.</p>;
  }

  return (
    <div style={{ height: 320 }}>
      <ResponsiveBar
        data={data}
        keys={['spend']}
        indexBy="label"
        theme={nivoTheme()}
        colors={[CATEGORICAL[0]]}
        margin={{ top: 20, right: 30, bottom: 60, left: 70 }}
        padding={0.3}
        axisBottom={{ tickRotation: -40 }}
        axisLeft={{ format: (v) => `$${Number(v).toLocaleString()}` }}
        valueFormat={(v) => `$${Number(v).toLocaleString()}`}
        borderRadius={3}
        enableGridX={false}
        enableLabel={false}
        animate={false}
      />
    </div>
  );
}
