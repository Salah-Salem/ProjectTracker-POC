'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { invalidate } from 'lib/api/invalidate';
import { qk } from 'lib/api/query-keys';

export const TIME_PAGE_SIZE = 10;
export type TimeLogBody = { workDate: string; durationMinutes: number; description: string | null };
export type MyTimeFilters = { from: string; to: string; page: number };

export function useTaskTimeLogs(taskId: number) {
  return useQuery({
    queryKey: qk.taskTimeLogs(taskId),
    queryFn: () => unwrap(api.GET('/api/tasks/{taskId}/time-logs', { params: { path: { taskId } } })),
  });
}

export function useMyTimeLogs(filters: MyTimeFilters) {
  return useQuery({
    queryKey: qk.timeLogs(filters),
    queryFn: () =>
      unwrap(api.GET('/api/time-logs', { params: { query: { from: filters.from, to: filters.to, page: filters.page, pageSize: TIME_PAGE_SIZE } } })),
    placeholderData: keepPreviousData,
  });
}

/** data-model.md §7: the task, its entries, every time-log list, the project and the dashboard. */
function useTimeInvalidation() {
  const qc = useQueryClient();
  return (taskId: number, projectId?: number) => invalidate.timeLogs(qc, taskId, projectId);
}

export function useLogTime(taskId: number, projectId?: number) {
  const refresh = useTimeInvalidation();
  return useMutation({
    mutationFn: (body: TimeLogBody) => unwrap(api.POST('/api/tasks/{taskId}/time-logs', { params: { path: { taskId } }, body })),
    onSuccess: () => refresh(taskId, projectId),
  });
}

export function useEditTimeLog() {
  const refresh = useTimeInvalidation();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; taskId: number; body: TimeLogBody }) =>
      unwrap(api.PUT('/api/time-logs/{timeLogId}', { params: { path: { timeLogId: id } }, body })),
    onSuccess: (_d, v) => refresh(v.taskId),
  });
}

export function useDeleteTimeLog() {
  const refresh = useTimeInvalidation();
  return useMutation({
    mutationFn: ({ id }: { id: number; taskId: number }) => unwrap(api.DELETE('/api/time-logs/{timeLogId}', { params: { path: { timeLogId: id } } })),
    onSuccess: (_d, v) => refresh(v.taskId),
  });
}
