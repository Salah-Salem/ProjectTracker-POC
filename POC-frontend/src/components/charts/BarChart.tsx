'use client';

import { ApexChart } from './Apex';
import { baseOptions, ordered } from './options';
import { useChartTheme } from './useChartTheme';
import type { ChartProps } from './types';

/** Magnitude by category: thin columns, 4px rounded ends on the baseline, a 2px surface gap. */
export function BarChart({ data, title, description, formatLabel = (l) => l, formatSeries = (s) => s, formatValue = String, formatTick, horizontal = false }: ChartProps & { horizontal?: boolean }) {
  const theme = useChartTheme();
  const rtl = theme.rtl && !horizontal;
  const labels = ordered(data.labels.map(formatLabel), rtl);
  const series = data.series.map((s) => ({ name: formatSeries(s.name), data: ordered(s.values, rtl) }));
  const base = baseOptions(theme, { labels, seriesCount: series.length, formatValue, formatTick: formatTick ?? formatValue });
  const height = horizontal ? Math.max(200, labels.length * 32 + 60) : 260;
  return (
    <div role="img" aria-label={description ? `${title}. ${description}` : title}>
      <ApexChart
        type="bar"
        height={height}
        series={series}
        options={{
          ...base,
          plotOptions: { bar: { horizontal, columnWidth: series.length > 1 ? '55%' : '40%', barHeight: '60%', borderRadius: 4, borderRadiusApplication: 'end' } },
          stroke: { show: true, width: 2, colors: [theme.chrome.surface] },
          ...(horizontal ? { yaxis: { ...base.yaxis, opposite: false }, grid: { ...base.grid, xaxis: { lines: { show: true } }, yaxis: { lines: { show: false } } } } : {}),
          tooltip: { ...base.tooltip, shared: series.length > 1 },
        }}
      />
    </div>
  );
}
