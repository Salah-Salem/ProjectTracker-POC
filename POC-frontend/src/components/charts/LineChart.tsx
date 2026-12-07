'use client';

import { ApexChart } from './Apex';
import { baseOptions, ordered } from './options';
import { useChartTheme } from './useChartTheme';
import type { ChartProps } from './types';

/** Change over time: 2px lines, markers only on hover (≥ 8px), a crosshair with a shared tooltip. */
export function LineChart({ data, title, description, formatLabel = (l) => l, formatSeries = (s) => s, formatValue = String, formatTick, categoryTitle, valueTitle }: ChartProps) {
  const theme = useChartTheme();
  const labels = ordered(data.labels.map(formatLabel), theme.rtl);
  const series = data.series.map((s) => ({ name: formatSeries(s.name), data: ordered(s.values, theme.rtl) }));
  const base = baseOptions(theme, { labels, seriesCount: series.length, formatValue, formatTick: formatTick ?? formatValue, categoryTitle, valueTitle });
  return (
    <div role="img" aria-label={description ? `${title}. ${description}` : title}>
      <ApexChart
        type="line"
        height={260}
        series={series}
        options={{
          ...base,
          stroke: { width: 2, curve: 'straight' },
          markers: { size: 0, strokeColors: theme.chrome.surface, strokeWidth: 2, hover: { size: 5 } },
          xaxis: { ...base.xaxis, crosshairs: { show: true, stroke: { color: theme.chrome.axis, width: 1, dashArray: 0 } }, tickAmount: Math.min(labels.length, 8) },
        }}
      />
    </div>
  );
}
