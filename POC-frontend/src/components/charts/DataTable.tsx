import type { ChartProps } from './types';

/** The table view of a chart: the same labels and values, readable without colour. */
export function DataTable({ data, title, formatLabel = (l) => l, formatSeries = (s) => s, formatValue = String }: ChartProps) {
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-gray-100 text-xs text-gray-600 dark:border-navy-700 dark:text-gray-400">
            <th scope="col" className="px-2 py-1.5 text-start font-medium">
              <span className="sr-only">{title}</span>
            </th>
            {data.series.map((s) => (
              <th key={s.name} scope="col" className="px-2 py-1.5 text-end font-medium">
                {formatSeries(s.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.labels.map((label, i) => (
            <tr key={label} className="border-b border-gray-50 last:border-0 dark:border-navy-700">
              <th scope="row" className="px-2 py-1.5 text-start font-normal text-navy-700 dark:text-white">
                <bdi>{formatLabel(label)}</bdi>
              </th>
              {data.series.map((s) => (
                <td key={s.name} className="px-2 py-1.5 text-end tabular-nums text-navy-700 dark:text-white">
                  {formatValue(s.values[i] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
