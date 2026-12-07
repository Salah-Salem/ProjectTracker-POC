'use client';

import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import type { Priority, ProjectStatus, TaskStatus } from 'lib/api/types';
import { cx } from 'lib/cx';
import { PROJECT_STATUS_LOOK, TASK_STATUS_LOOK, statusColor } from 'lib/status-theme';

export type Tone = 'gray' | 'blue' | 'amber' | 'red' | 'green' | 'purple';
const TONES: Record<Tone, string> = {
  gray: 'bg-gray-100 text-gray-800 dark:bg-navy-700 dark:text-gray-200',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  green: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200',
  purple: 'bg-brand-50 text-brand-700 dark:bg-navy-700 dark:text-brand-200',
};

/** Always text plus colour (FR-031). */
export function Badge({ tone = 'gray', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', TONES[tone], className)}>
      {children}
    </span>
  );
}

const PRIORITY_TONES: Record<Priority, Tone> = { Low: 'gray', Medium: 'blue', High: 'amber', Critical: 'red' };

/**
 * A status, the same on every page: PrimeReact's Tag (unstyled) with the status icon in its colour, a tint of that
 * colour behind, and the translated name in the normal text ink (text never wears the status colour, so it stays
 * readable in both themes). The look comes from lib/status-theme.
 */
export function StatusBadge(props: { kind: 'task'; status: TaskStatus } | { kind: 'project'; status: ProjectStatus }) {
  const t = useTranslations('enums');
  const { kind, status } = props;
  const { icon: Icon } = kind === 'task' ? TASK_STATUS_LOOK[props.status] : PROJECT_STATUS_LOOK[props.status];
  const label = kind === 'task' ? t(`taskStatus.${props.status}`) : t(`projectStatus.${props.status}`);
  const color = statusColor(kind, status);
  return (
    <Tag
      unstyled
      value={label}
      data-status={status}
      icon={<Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" style={{ color }} />}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium text-navy-700 dark:text-white"
      style={{ backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`, borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}
    />
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const t = useTranslations('enums');
  return <Badge tone={PRIORITY_TONES[priority]}>{t(`priority.${priority}`)}</Badge>;
}
