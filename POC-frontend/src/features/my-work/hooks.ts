'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';

export const MY_PAGE_SIZE = 20;

export function useMyTasks(includeDone: boolean, page: number) {
  return useQuery({
    queryKey: qk.myTasks({ includeDone, page }),
    queryFn: () => unwrap(api.GET('/api/tasks/mine', { params: { query: { includeDone, page, pageSize: MY_PAGE_SIZE } } })),
    placeholderData: keepPreviousData,
  });
}

export function useAvailableTasks(page: number) {
  return useQuery({
    queryKey: qk.availableTasks({ page }),
    queryFn: () => unwrap(api.GET('/api/tasks/available', { params: { query: { page, pageSize: MY_PAGE_SIZE } } })),
    placeholderData: keepPreviousData,
  });
}

/** FR-018: one action; afterwards both personal lists, the task and the dashboard refresh. */
export function useSelfAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: number) => unwrap(api.POST('/api/tasks/{taskId}/self-assign', { params: { path: { taskId } } })),
    onSuccess: (task) => qc.setQueryData(qk.task(task.id), task),
    // ['tasks'] covers ['tasks','available'], ['tasks','mine'] and the project lists.
    onSettled: (_data, _error, taskId) =>
      Promise.all([qk.tasksAll(), qk.task(taskId), qk.dashboardAll()].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}
