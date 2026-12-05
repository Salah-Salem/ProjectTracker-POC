'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';
import type { Priority, TaskStatus } from 'lib/api/types';

// data-model.md §6 `/dashboard`; every card and chart is keyed ['dashboard', endpoint, filters].
export type DashboardFilters = {
  from?: string;
  to?: string;
  projectId?: number;
  teamId?: number;
  assigneeId?: string;
  status?: TaskStatus;
  priority?: Priority;
};

export const CHART_ENDPOINTS = [
  'projects-by-status',
  'tasks-by-status',
  'tasks-by-priority',
  'tasks-over-time',
  'workload',
  'effort',
  'overdue-by-project',
  'time-summary',
] as const;
export type ChartEndpoint = (typeof CHART_ENDPOINTS)[number];

const query = (f: DashboardFilters) => ({ params: { query: { ...f } } });

export function useDashboardSummary(filters: DashboardFilters) {
  return useQuery({
    queryKey: qk.dashboard('summary', filters),
    queryFn: () => unwrap(api.GET('/api/dashboard/summary', query(filters))),
    placeholderData: keepPreviousData,
  });
}

/** One chart endpoint; `enabled` lets the page skip charts outside the caller's scope. */
export function useDashboardChart(endpoint: ChartEndpoint, filters: DashboardFilters, enabled = true) {
  return useQuery({
    queryKey: qk.dashboard(endpoint, filters),
    queryFn: () => unwrap(api.GET(`/api/dashboard/${endpoint}`, query(filters))),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** The projects the caller can see, for the project filter. */
export function useFilterProjects() {
  return useQuery({
    queryKey: qk.projects({ pageSize: 100, purpose: 'filter' }),
    queryFn: () => unwrap(api.GET('/api/projects', { params: { query: { page: 1, pageSize: 100 } } })),
    staleTime: 5 * 60_000,
  });
}
