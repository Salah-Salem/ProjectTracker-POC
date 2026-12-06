'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Task } from 'lib/api/types';
import { useFormat } from 'lib/use-format';
import { Badge, DataTable, PriorityBadge, StatusBadge, type DataTableColumn, type DataTableSort, type PaginationProps } from 'components/ui';
import type { TaskSort, TaskSortField } from './hooks';

type Props = {
  tasks: Task[];
  label: string;
  sort?: TaskSort;
  onSort?: (sort: TaskSort | null) => void;
  /** Extra per-row action, e.g. "Take task" on the available list. */
  action?: (task: Task) => React.ReactNode;
  /** Adds a project column (personal lists span projects). */
  showProject?: boolean;
  pagination?: Omit<PaginationProps, 'className'>;
};

const toTableSort = (sort: TaskSort | undefined): DataTableSort | null =>
  !sort ? null : sort.startsWith('-') ? { field: sort.slice(1), order: 'desc' } : { field: sort, order: 'asc' };

const fromTableSort = (sort: DataTableSort | null): TaskSort | null =>
  !sort ? null : ((sort.order === 'desc' ? `-${sort.field}` : sort.field) as TaskSort);

/** Task rows on the shared `DataTable`; sortable columns are server-side (`sort` URL param). */
export function TaskTable({ tasks, label, sort, onSort, action, showProject = false, pagination }: Props) {
  const t = useTranslations('tasks');
  const tc = useTranslations('common');
  const fmt = useFormat();
  const sortable = (field: TaskSortField) => ({ id: field, sortable: true });

  const columns: DataTableColumn<Task>[] = [
    ...(showProject
      ? [
          {
            id: 'project',
            header: t('fields.project'),
            className: 'w-24',
            cell: (task: Task) => (
              <Link href={`/projects/${task.projectId}`} className="relative z-10 font-mono text-xs font-semibold text-brand-500 hover:underline dark:text-brand-200">
                <bdi dir="ltr">{task.key.slice(0, task.key.lastIndexOf('-'))}</bdi>
              </Link>
            ),
          },
        ]
      : []),
    {
      ...sortable('key'),
      header: t('fields.key'),
      className: 'w-28 whitespace-nowrap',
      cell: (task) => (
        <span className="font-mono text-sm font-semibold text-gray-600 dark:text-gray-300">
          <bdi dir="ltr">{task.key}</bdi>
        </span>
      ),
    },
    {
      id: 'title',
      header: t('fields.title'),
      className: 'min-w-48',
      cell: (task) => (
        <Link href={`/tasks/${task.id}`} className="font-medium text-navy-700 after:absolute after:inset-0 hover:text-brand-500 dark:text-white">
          <bdi>{task.title}</bdi>
        </Link>
      ),
    },
    { ...sortable('status'), header: t('fields.status'), className: 'w-32', cell: (task) => <StatusBadge kind="task" status={task.status} /> },
    { ...sortable('priority'), header: t('fields.priority'), className: 'w-28', cell: (task) => <PriorityBadge priority={task.priority} /> },
    {
      id: 'assignee',
      header: t('fields.assignee'),
      className: 'w-44 text-gray-600 dark:text-gray-300',
      cell: (task) => (task.assignee ? <bdi>{task.assignee.displayName}</bdi> : tc('unassigned')),
    },
    {
      ...sortable('dueDate'),
      header: t('fields.dueDate'),
      className: 'w-36 text-gray-600 dark:text-gray-300',
      cell: (task) => (
        <span className="flex flex-wrap items-center gap-2">
          {fmt.date(task.dueDate) || '—'}
          {task.isOverdue && <Badge tone="red">{t('overdue')}</Badge>}
        </span>
      ),
    },
    ...(action
      ? [{ id: 'action', header: tc('actions'), srOnlyHeader: true, align: 'end' as const, cell: (task: Task) => <span className="relative z-10">{action(task)}</span> }]
      : []),
  ];

  return (
    <DataTable
      rows={tasks}
      columns={columns}
      dataKey="id"
      label={label}
      rowAttributes={(task) => ({ 'data-key': task.key })}
      sort={toTableSort(sort)}
      onSort={onSort ? (s) => onSort(fromTableSort(s)) : undefined}
      pagination={pagination}
    />
  );
}
