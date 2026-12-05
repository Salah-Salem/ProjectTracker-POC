'use client';

import { useTranslations } from 'next-intl';
import type { Priority, ProjectStatus, TaskStatus } from 'lib/api/types';
import { cx } from 'lib/cx';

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

const TASK_TONES: Record<TaskStatus, Tone> = {
  New: 'gray',
  ToDo: 'gray',
  InProgress: 'blue',
  InReview: 'purple',
  Blocked: 'red',
  Resolved: 'green',
  Closed: 'gray',
  Reopened: 'amber',
};
const PROJECT_TONES: Record<ProjectStatus, Tone> = {
  New: 'gray',
  Active: 'blue',
  OnHold: 'amber',
  Resolved: 'green',
  Closed: 'gray',
  Archived: 'gray',
};
const PRIORITY_TONES: Record<Priority, Tone> = { Low: 'gray', Medium: 'blue', High: 'amber', Critical: 'red' };

export function StatusBadge(props: { kind: 'task'; status: TaskStatus } | { kind: 'project'; status: ProjectStatus }) {
  const t = useTranslations('enums');
  if (props.kind === 'task') return <Badge tone={TASK_TONES[props.status]}>{t(`taskStatus.${props.status}`)}</Badge>;
  return <Badge tone={PROJECT_TONES[props.status]}>{t(`projectStatus.${props.status}`)}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const t = useTranslations('enums');
  return <Badge tone={PRIORITY_TONES[priority]}>{t(`priority.${priority}`)}</Badge>;
}
