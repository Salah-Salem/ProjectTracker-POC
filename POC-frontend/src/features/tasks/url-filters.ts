'use client';

import { PRIORITIES, type Priority, type TaskStatus } from 'lib/api/types';
import { TASK_STATUSES } from 'lib/workflow';
import type { useUrlState } from 'lib/url-state';
import { TASK_SORTS, type TaskFilters, type TaskSort } from './hooks';

// data-model.md §6 `/projects/[id]` (Tasks tab) searchParams.
export const TASK_FILTER_KEYS = ['teamId', 'assigneeId', 'status', 'priority', 'dueFrom', 'dueTo', 'search', 'sort'] as const;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function readTaskFilters(url: ReturnType<typeof useUrlState>): TaskFilters {
  const teamId = Number.parseInt(url.get('teamId'), 10);
  const sort = url.get('sort');
  const field = sort.replace(/^-/, '');
  return {
    teamId: Number.isInteger(teamId) && teamId > 0 ? teamId : undefined,
    assigneeId: url.get('assigneeId') || undefined,
    status: url.getAll('status').filter((s): s is TaskStatus => (TASK_STATUSES as readonly string[]).includes(s)),
    priority: url.getAll('priority').filter((p): p is Priority => (PRIORITIES as readonly string[]).includes(p)),
    dueFrom: YMD.test(url.get('dueFrom')) ? url.get('dueFrom') : undefined,
    dueTo: YMD.test(url.get('dueTo')) ? url.get('dueTo') : undefined,
    search: url.get('search') || undefined,
    sort: (TASK_SORTS as readonly string[]).includes(field) ? (sort as TaskSort) : undefined,
    page: url.page,
  };
}

export const hasTaskFilters = (f: TaskFilters) =>
  !!(f.teamId || f.assigneeId || f.status?.length || f.priority?.length || f.dueFrom || f.dueTo || f.search);
