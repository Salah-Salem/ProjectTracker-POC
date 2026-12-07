import type { ChartData } from 'lib/api/types';

export type ChartProps = {
  data: ChartData;
  /** Accessible name and description of the plot (also used by the table view). */
  title: string;
  description?: string;
  /** Translates a category label (enum values go through `enums.*`). */
  formatLabel?: (label: string) => string;
  /** Translates a series name. */
  formatSeries?: (name: string) => string;
  /** Formats a value for tooltips and the table. */
  formatValue?: (value: number) => string;
  /** Formats an axis tick (defaults to `formatValue`). */
  formatTick?: (value: number) => string;
  /** Axis titles, so the reader knows what each axis measures (e.g. "Status" / "Number of tasks"). */
  categoryTitle?: string;
  valueTitle?: string;
};
