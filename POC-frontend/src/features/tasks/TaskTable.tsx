'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdArrowDownward, MdArrowUpward, MdUnfoldMore } from 'react-icons/md';
import type { Task } from 'lib/api/types';
import { cx } from 'lib/cx';
import { useFormat } from 'lib/use-format';
import { Badge, PriorityBadge, StatusBadge } from 'components/ui';
import type { TaskSort, TaskSortField } from './hooks';

const COLS = 'md:grid-cols-[7rem_1fr_8rem_7rem_11rem_9rem]';
const COLS_WITH_PROJECT = 'md:grid-cols-[6rem_7rem_1fr_8rem_7rem_11rem_9rem]';

type Props = {
  tasks: Task[];
  label: string;
  sort?: TaskSort;
  onSort?: (sort: TaskSort | null) => void;
  /** Extra per-row action, e.g. "Take task" on the available list. */
  action?: (task: Task) => React.ReactNode;
  /** Adds a project column (personal lists span projects). */
  showProject?: boolean;
};

/** Task rows: a table on `md` and up, stacked cards below (FR-030). */
export function TaskTable({ tasks, label, sort, onSort, action, showProject = false }: Props) {
  const cols = showProject ? COLS_WITH_PROJECT : COLS;
  const t = useTranslations('tasks');
  const tc = useTranslations('common');
  const fmt = useFormat();

  const header = (field: TaskSortField | null, text: string) => {
    if (!field || !onSort) return <span role="columnheader">{text}</span>;
    const dir = sort === field ? 'ascending' : sort === `-${field}` ? 'descending' : 'none';
    const next: TaskSort | null = dir === 'none' ? field : dir === 'ascending' ? `-${field}` : null;
    const Icon = dir === 'ascending' ? MdArrowUpward : dir === 'descending' ? MdArrowDownward : MdUnfoldMore;
    return (
      <span role="columnheader" aria-sort={dir}>
        <button type="button" onClick={() => onSort(next)} aria-label={t('table.sortBy', { column: text })} className="inline-flex items-center gap-1 uppercase hover:text-navy-700 dark:hover:text-white">
          {text}
          <Icon aria-hidden="true" className="h-4 w-4" />
        </button>
      </span>
    );
  };

  return (
    <div role="table" aria-label={label} className="w-full">
      <div role="rowgroup" className={cx('hidden border-b border-gray-100 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 md:grid md:gap-4 dark:border-navy-700', cols)}>
        <div role="row" className="contents">
          {showProject && header(null, t('fields.project'))}
          {header('key', t('fields.key'))}
          {header(null, t('fields.title'))}
          {header('status', t('fields.status'))}
          {header('priority', t('fields.priority'))}
          {header(null, t('fields.assignee'))}
          {header('dueDate', t('fields.dueDate'))}
        </div>
      </div>
      <div role="rowgroup">
        {tasks.map((task) => (
          <div
            key={task.id}
            role="row"
            data-key={task.key}
            className={cx(
              'relative grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 border-b border-gray-100 px-5 py-4 last:border-b-0 hover:bg-lightPrimary md:gap-4 dark:border-navy-700 dark:hover:bg-navy-700/40',
              cols,
            )}
          >
            {showProject && (
              <span role="cell" className="col-span-2 md:col-span-1">
                <Link href={`/projects/${task.projectId}`} className="relative z-10 font-mono text-xs font-semibold text-brand-500 hover:underline dark:text-brand-200">
                  <bdi dir="ltr">{task.key.slice(0, task.key.lastIndexOf('-'))}</bdi>
                </Link>
              </span>
            )}
            <span role="cell" className="font-mono text-sm font-semibold text-gray-600 dark:text-gray-300">
              <bdi dir="ltr">{task.key}</bdi>
            </span>
            <span role="cell" className="min-w-0">
              <Link href={`/tasks/${task.id}`} className="font-medium text-navy-700 after:absolute after:inset-0 hover:text-brand-500 dark:text-white">
                <bdi>{task.title}</bdi>
              </Link>
            </span>
            <span role="cell">
              <StatusBadge kind="task" status={task.status} />
            </span>
            <span role="cell">
              <PriorityBadge priority={task.priority} />
            </span>
            <span role="cell" className="truncate text-sm text-gray-600 dark:text-gray-300">
              {task.assignee ? <bdi>{task.assignee.displayName}</bdi> : tc('unassigned')}
            </span>
            <span role="cell" className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              {fmt.date(task.dueDate) || '—'}
              {task.isOverdue && <Badge tone="red">{t('overdue')}</Badge>}
            </span>
            {action && (
              <span role="cell" className={cx('relative z-10 col-span-2 md:justify-self-end', showProject ? 'md:col-span-7' : 'md:col-span-6')}>
                {action(task)}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
