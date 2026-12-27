import { ResponsiveLine } from '@nivo/line';
import { CATEGORICAL, nivoTheme } from './palette';
import type { NetWorthPoint } from './netWorth';

interface NetWorthChartProps {
  data: NetWorthPoint[];
}

export default function NetWorthChart({ data }: NetWorthChartProps) {
  const color = CATEGORICAL[0];

  if (data.length === 0) {
    return <p>Not enough data yet — record some transactions and account balances to see your net worth trend.</p>;
  }

  const series = [{ id: 'Net worth', data: data.map((p) => ({ x: p.date, y: p.netWorth })) }];

  return (
    <div style={{ height: 320 }}>
      <ResponsiveLine
        data={series}
        theme={nivoTheme()}
        colors={[color]}
        margin={{ top: 20, right: 30, bottom: 50, left: 70 }}
        xScale={{ type: 'point' }}
        yScale={{ type: 'linear', min: 'auto', max: 'auto' }}
        axisBottom={{ tickRotation: -30 }}
        axisLeft={{ format: (v) => `$${Number(v).toLocaleString()}` }}
        lineWidth={2}
        enablePoints={data.length < 20}
        pointSize={8}
        enableArea
        areaOpacity={0.15}
        curve="monotoneX"
        enableGridX={false}
        useMesh
        animate={false}
      />
    </div>
  );
}
