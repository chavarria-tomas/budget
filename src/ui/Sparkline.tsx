interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
}

// Matches --accent — a single-series inline trend indicator, not a multi-series
// chart, so it follows the app's own accent color rather than the chart categorical
// palette (which exists specifically for telling series apart from each other).
const ACCENT = '#8cd0d3';

/** Tiny inline trend line — deliberately dependency-free (no Nivo) since list views can render dozens at once. */
export default function Sparkline({ values, width = 64, height = 20 }: SparklineProps) {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const stepX = width / (values.length - 1);

  const points = values
    .map((v, i) => {
      const x = i * stepX;
      const y = height - ((v - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} className="sparkline" aria-hidden="true">
      <polyline points={points} fill="none" stroke={ACCENT} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
