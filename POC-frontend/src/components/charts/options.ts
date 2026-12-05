import type { ApexOptions } from 'apexcharts';
import type { useChartTheme } from './useChartTheme';

type Theme = ReturnType<typeof useChartTheme>;

/** Shared chart chrome: recessive grid and axes, text inks (never series colours), thin marks. */
export function baseOptions(theme: Theme, opts: { labels: string[]; seriesCount: number; formatValue: (v: number) => string; formatTick: (v: number) => string }): ApexOptions {
  const { chrome } = theme;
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
      labels: { style: { colors: chrome.muted }, hideOverlappingLabels: true, trim: true },
      tooltip: { enabled: false },
    },
    yaxis: {
      opposite: theme.rtl,
      forceNiceScale: true,
      min: 0,
      labels: { style: { colors: chrome.muted }, formatter: (v: number) => opts.formatTick(v) },
    },
    tooltip: { theme: theme.mode, shared: true, intersect: false, y: { formatter: (v: number) => opts.formatValue(v) } },
    states: { active: { filter: { type: 'none' } } },
  };
}

/** RTL reads right-to-left: reverse the categories and every series with them (research R16). */
export function ordered<T>(items: readonly T[], rtl: boolean): T[] {
  return rtl ? [...items].reverse() : [...items];
}
