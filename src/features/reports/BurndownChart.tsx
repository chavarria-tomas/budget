import { ResponsiveLine } from '@nivo/line';
import { CATEGORICAL, nivoTheme } from './palette';
import type { BurndownResult } from './burndown';

interface BurndownChartProps {
  data: BurndownResult;
}

export default function BurndownChart({ data }: BurndownChartProps) {
  if (data.series.length === 0) {
    return <p>Not enough data yet.</p>;
  }

  const series = [
    { id: 'Ideal pace', data: data.series.map((p) => ({ x: p.date, y: p.idealRemaining })) },
    {
      id: 'Actual remaining',
      data: data.series.filter((p) => p.actualRemaining !== null).map((p) => ({ x: p.date, y: p.actualRemaining })),
    },
  ];

  // The x scale is 'point' (one categorical position per date), so a plain tick COUNT
  // doesn't thin anything out — Nivo still renders one label per point, which for a
  // year's worth of days is ~365 overlapping labels. Sample explicit tick values
  // instead (first point, last point, and evenly-spaced ones in between).
  const maxTicks = 8;
  const step = Math.max(1, Math.ceil(data.series.length / maxTicks));
  const tickValues = data.series.filter((_, i) => i % step === 0 || i === data.series.length - 1).map((p) => p.date);

  return (
    <div style={{ height: 320 }}>
      <ResponsiveLine
        data={series}
        theme={nivoTheme()}
        colors={[CATEGORICAL[0], CATEGORICAL[1]]}
        margin={{ top: 20, right: 120, bottom: 50, left: 70 }}
        xScale={{ type: 'point' }}
        yScale={{ type: 'linear', min: 'auto', max: 'auto' }}
        axisBottom={{ tickRotation: -30, tickValues }}
        axisLeft={{ format: (v) => `$${Number(v).toLocaleString()}` }}
        lineWidth={2}
        enablePoints={false}
        enableArea={false}
        curve="linear"
        enableGridX={false}
        useMesh
        animate={false}
        legends={[
          {
            anchor: 'bottom-right',
            direction: 'column',
            translateX: 110,
            itemWidth: 100,
            itemHeight: 20,
            symbolSize: 10,
            data: series.map((s, i) => ({ id: s.id, label: s.id, color: [CATEGORICAL[0], CATEGORICAL[1]][i] })),
          },
        ]}
      />
    </div>
  );
}
