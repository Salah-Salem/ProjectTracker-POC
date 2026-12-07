'use client';

import { ApexChart } from './Apex';
import { baseOptions, ordered } from './options';
import { useChartTheme } from './useChartTheme';
import type { ChartProps } from './types';

/**
 * Magnitude by category: thin columns, 4px rounded ends on the baseline, a 2px surface gap.
 * `colorFor` colours each bar by its category (e.g. a status's own colour) for a single-series chart; the bar's
 * category label still names it, so colour is never the only cue.
 */
export function BarChart({
  data,
  title,
  description,
  formatLabel = (l) => l,
  formatSeries = (s) => s,
  formatValue = String,
  formatTick,
  categoryTitle,
  valueTitle,
  horizontal = false,
  colorFor,
}: ChartProps & { horizontal?: boolean; colorFor?: (label: string, mode: 'light' | 'dark') => string | undefined }) {
  const theme = useChartTheme();
  const rtl = theme.rtl && !horizontal;
  const labels = ordered(data.labels.map(formatLabel), rtl);
  const perBar = colorFor && data.series.length === 1 ? ordered(data.labels, rtl).map((l, i) => colorFor(l, theme.mode) ?? theme.series[i % theme.series.length]) : undefined;
  const series = data.series.map((s) => ({ name: formatSeries(s.name), data: ordered(s.values, rtl) }));
  const base = baseOptions(theme, { labels, seriesCount: series.length, formatValue, formatTick: formatTick ?? formatValue, horizontal, categoryTitle, valueTitle });
  const height = horizontal ? Math.max(200, labels.length * 32 + 60) : 260;
  return (
    <div role="img" aria-label={description ? `${title}. ${description}` : title}>
      <ApexChart
        type="bar"
        height={height}
        series={series}
        options={{
          ...base,
          ...(perBar ? { colors: perBar, legend: { show: false } } : {}),
          plotOptions: { bar: { horizontal, distributed: !!perBar, columnWidth: series.length > 1 ? '55%' : '40%', barHeight: '60%', borderRadius: 4, borderRadiusApplication: 'end' } },
          stroke: { show: true, width: 2, colors: [theme.chrome.surface] },
          ...(horizontal ? { grid: { ...base.grid, xaxis: { lines: { show: true } }, yaxis: { lines: { show: false } } } } : {}),
          tooltip: { ...base.tooltip, shared: series.length > 1 },
        }}
      />
    </div>
  );
}
