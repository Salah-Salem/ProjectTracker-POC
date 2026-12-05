'use client';

import { PRIORITIES, type Priority, type TaskStatus } from 'lib/api/types';
import { TASK_STATUSES } from 'lib/workflow';
import type { useUrlState } from 'lib/url-state';
import type { DashboardFilters } from './hooks';

// data-model.md §6 `/dashboard` searchParams.
export const DASHBOARD_FILTER_KEYS = ['from', 'to', 'projectId', 'teamId', 'assigneeId', 'status', 'priority'] as const;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const id = (v: string) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export function readDashboardFilters(url: ReturnType<typeof useUrlState>): DashboardFilters {
  const status = url.get('status');
  const priority = url.get('priority');
  const f: DashboardFilters = {
    from: YMD.test(url.get('from')) ? url.get('from') : undefined,
    to: YMD.test(url.get('to')) ? url.get('to') : undefined,
    projectId: id(url.get('projectId')),
    teamId: id(url.get('teamId')),
    assigneeId: url.get('assigneeId') || undefined,
    status: (TASK_STATUSES as readonly string[]).includes(status) ? (status as TaskStatus) : undefined,
    priority: (PRIORITIES as readonly string[]).includes(priority) ? (priority as Priority) : undefined,
  };
  // Drop undefined keys so the query key is stable.
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as DashboardFilters;
}

export const clearDashboardFilters = () => Object.fromEntries(DASHBOARD_FILTER_KEYS.map((k) => [k, null]));
