import type { ApexOptions } from 'apexcharts';
import type { useChartTheme } from './useChartTheme';

type Theme = ReturnType<typeof useChartTheme>;

/** Shared chart chrome: recessive grid and axes, text inks (never series colours), thin marks. */
export function baseOptions(
  theme: Theme,
  opts: {
    labels: string[];
    seriesCount: number;
    formatValue: (v: number) => string;
    formatTick: (v: number) => string;
    /** Bars run sideways: categories on the y-axis, values on the x-axis. */
    horizontal?: boolean;
    categoryTitle?: string;
    valueTitle?: string;
  },
): ApexOptions {
  const { chrome } = theme;
  const horizontal = opts.horizontal ?? false;
  const axisTitle = (text?: string) => ({ text, style: { color: chrome.muted, fontSize: '12px', fontWeight: 500 } });
  // Only the value axis is number-formatted. ApexCharts swaps the axes for horizontal bars, so there the y-axis
  // labels are category names (people, projects): number-formatting them is what printed "NaN" on the Workload chart.
  const valueTick = (v: number | string) => (typeof v === 'number' || (v !== '' && !Number.isNaN(Number(v))) ? opts.formatTick(Number(v)) : String(v));
  return {
    chart: {
      background: 'transparent',
      fontFamily: 'inherit',
      foreColor: chrome.muted,
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
    },
    colors: [...theme.series],
    theme: { mode: theme.mode },
    dataLabels: { enabled: false },
    legend: {
      show: opts.seriesCount >= 2,
      position: 'top',
      horizontalAlign: theme.rtl ? 'right' : 'left',
      labels: { colors: chrome.text },
      markers: { size: 6 },
    },
    grid: { borderColor: chrome.grid, strokeDashArray: 0, xaxis: { lines: { show: false } } },
    xaxis: {
      categories: opts.labels,
      axisBorder: { color: chrome.axis },
      axisTicks: { color: chrome.axis },
      labels: { style: { colors: chrome.muted }, hideOverlappingLabels: true, trim: true, ...(horizontal ? { formatter: valueTick } : {}) },
      title: axisTitle(horizontal ? opts.valueTitle : opts.categoryTitle),
      tooltip: { enabled: false },
    },
    yaxis: {
      opposite: theme.rtl && !horizontal,
      forceNiceScale: !horizontal,
      ...(horizontal ? {} : { min: 0 }),
      labels: { style: { colors: chrome.muted }, maxWidth: 160, formatter: horizontal ? (v: number | string) => String(v) : valueTick },
      title: axisTitle(horizontal ? opts.categoryTitle : opts.valueTitle),
    },
    tooltip: { theme: theme.mode, shared: true, intersect: false, y: { formatter: (v: number) => opts.formatValue(v) } },
    states: { active: { filter: { type: 'none' } } },
  };
}

/** RTL reads right-to-left: reverse the categories and every series with them (research R16). */
export function ordered<T>(items: readonly T[], rtl: boolean): T[] {
  return rtl ? [...items].reverse() : [...items];
}
