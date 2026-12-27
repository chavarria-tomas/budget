// The app is a single fixed dark theme (Zenburn-derived), but Zenburn's own pastels
// are deliberately pale/low-chroma — they fail the dark-mode categorical band
// (OKLCH L 0.48-0.67, chroma >= 0.10) outright, which is the opposite of what a
// chart needs for series identity. So chart DATA MARKS keep the dataviz skill's own
// validated default categorical/sequential palette (confirmed passing in palette.md);
// only the CHROME (axis, grid, tooltip, background) is re-themed to match the app.

export const CATEGORICAL = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181'];

// Single-hue sequential ramp (blue), for magnitude encodings (treemap size, net worth line).
export const SEQUENTIAL = ['#104281', '#184f95', '#1c5cab', '#2a78d6', '#3987e5', '#86b6ef'];

export const CHROME = {
  surface: '#383838', // matches --surface
  primaryInk: '#dcdccc', // matches --ink
  secondaryInk: '#9fafa0', // matches --ink-muted
  mutedInk: '#7a8a7c', // matches --ink-faint
  gridline: '#454545', // matches --surface-raised
  baseline: '#525252', // matches --border
};

export function nivoTheme() {
  const c = CHROME;
  return {
    background: 'transparent',
    text: { fill: c.secondaryInk, fontSize: 12 },
    axis: {
      ticks: { line: { stroke: c.baseline }, text: { fill: c.mutedInk, fontSize: 11 } },
      legend: { text: { fill: c.secondaryInk, fontSize: 12 } },
      domain: { line: { stroke: c.baseline } },
    },
    grid: { line: { stroke: c.gridline, strokeWidth: 1 } },
    tooltip: {
      container: {
        background: c.surface,
        color: c.primaryInk,
        fontSize: 12,
        boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
      },
    },
    labels: { text: { fill: c.primaryInk, fontSize: 11 } },
  };
}
