'use client';

import { useTranslations } from 'next-intl';
import { MeterGroup, type MeterGroupProps, type MeterGroupValue } from 'primereact/metergroup';
import type { TaskStatus } from 'lib/api/types';
import { TASK_STATUS_LOOK, statusColor } from 'lib/status-theme';
import { useFormat } from 'lib/use-format';
import { TASK_STATUSES } from 'lib/workflow';

type Segment = MeterGroupValue & { status: TaskStatus };

/**
 * How tasks split across the five statuses: PrimeReact's MeterGroup (unstyled) as one bar of status-coloured
 * segments in workflow order, then a legend listing every status with its icon, name, count and share. The legend
 * carries the numbers, so the bar never has to be read by colour alone.
 */
export function StatusDistribution({ counts, label }: { counts: Record<TaskStatus, number>; label: string }) {
  const t = useTranslations('enums.taskStatus');
  const fmt = useFormat();
  const total = TASK_STATUSES.reduce((sum, s) => sum + counts[s], 0);
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  // Only non-empty statuses get a segment, so the 2px gaps sit between real segments.
  const values: Segment[] = TASK_STATUSES.filter((s) => counts[s] > 0).map((s) => ({ status: s, label: t(s), value: counts[s], color: statusColor('task', s) }));

  const renderSegment = (m: Segment) => (
    <span
      key={m.status}
      data-status={m.status}
      title={`${m.label}: ${fmt.number(m.value ?? 0)} (${share(m.value ?? 0)}%)`}
      className="h-full"
      style={{ backgroundColor: m.color, flexGrow: m.value, flexBasis: 0 }}
    />
  );

  // MeterGroup supports `unstyled` and passes extra attributes to its root at runtime, but its typings omit both.
  const rootAttrs = { unstyled: true, 'aria-label': label } as Partial<MeterGroupProps>;

  return (
    <MeterGroup
      {...rootAttrs}
      values={values}
      max={Math.max(total, 1)}
      pt={{
        root: { className: 'flex flex-col gap-3' },
        metercontainer: { className: 'flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-gray-100 dark:bg-navy-700' },
      }}
      // Segments grow by their count (not by rounded percentages), so they always fill the bar exactly.
      // PrimeReact calls this with the value's own fields plus `index`; its typings declare a different shape.
      meter={renderSegment as unknown as MeterGroupProps['meter']}
      labelList={() => (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs sm:grid-cols-3">
          {TASK_STATUSES.map((s) => {
            const Icon = TASK_STATUS_LOOK[s].icon;
            return (
              <li key={s} className="flex items-center gap-1.5" data-testid={`status-count-${s}`}>
                <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" style={{ color: statusColor('task', s) }} />
                <span className="truncate text-gray-600 dark:text-gray-400">{t(s)}</span>
                <span className="ms-auto font-medium tabular-nums text-navy-700 dark:text-white">{fmt.number(counts[s])}</span>
                <span className="w-9 text-end tabular-nums text-gray-500 dark:text-gray-400">{share(counts[s])}%</span>
              </li>
            );
          })}
        </ul>
      )}
    />
  );
}
