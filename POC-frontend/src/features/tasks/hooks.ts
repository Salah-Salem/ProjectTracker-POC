'use client';

import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { invalidate } from 'lib/api/invalidate';
import { qk } from 'lib/api/query-keys';
import type { CreateTaskRequest, Priority, Task, TaskStatus, UpdateTaskRequest } from 'lib/api/types';
import { watchTask } from 'features/notifications/connection';

export const TASK_PAGE_SIZE = 10;
export const TASK_SORTS = ['key', 'dueDate', 'priority', 'status', 'createdAt'] as const;
export type TaskSortField = (typeof TASK_SORTS)[number];
export type TaskSort = TaskSortField | `-${TaskSortField}`;

export type TaskFilters = {
  teamId?: number;
  assigneeId?: string;
  status?: TaskStatus[];
  priority?: Priority[];
  dueFrom?: string;
  dueTo?: string;
  search?: string;
  sort?: TaskSort;
  page?: number;
};

export function useProjectTasks(projectId: number, filters: TaskFilters) {
  return useQuery({
    queryKey: qk.tasks(projectId, filters),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects/{projectId}/tasks', {
          params: {
            path: { projectId },
            query: {
              teamId: filters.teamId,
              assigneeId: filters.assigneeId || undefined,
              status: filters.status?.length ? filters.status : undefined,
              priority: filters.priority?.length ? filters.priority : undefined,
              dueFrom: filters.dueFrom || undefined,
              dueTo: filters.dueTo || undefined,
              search: filters.search || undefined,
              sort: filters.sort,
              page: filters.page ?? 1,
              pageSize: TASK_PAGE_SIZE,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useTask(taskId: number) {
  return useQuery({
    queryKey: qk.task(taskId),
    queryFn: () => unwrap(api.GET('/api/tasks/{taskId}', { params: { path: { taskId } } })),
  });
}

export function useTaskHistory(taskId: number) {
  return useQuery({
    queryKey: qk.taskHistory(taskId),
    queryFn: () => unwrap(api.GET('/api/tasks/{taskId}/history', { params: { path: { taskId } } })),
  });
}

export function useTaskComments(taskId: number) {
  useLiveTaskComments(taskId);
  return useQuery({
    queryKey: qk.taskComments(taskId),
    queryFn: () => unwrap(api.GET('/api/tasks/{taskId}/comments', { params: { path: { taskId }, query: { page: 1, pageSize: 100 } } })),
  });
}

/**
 * Keeps the thread live while it is on screen: when anyone adds, edits or deletes a comment on this
 * task (another user, or this user in another tab), the service pushes "comments changed" over the
 * shared notification socket and the thread refetches. The push carries only the task id; the
 * refetch goes through the API, so each viewer gets their own "can edit" flags.
 */
function useLiveTaskComments(taskId: number) {
  const qc = useQueryClient();
  useEffect(() => watchTask(taskId, () => void qc.invalidateQueries({ queryKey: qk.taskCommentsAll(taskId) })), [qc, taskId]);
}

/** Puts the returned task in the cache and invalidates what depends on it (data-model.md §7). */
function useTaskWrite<TArgs>(taskId: number, fn: (args: TArgs) => Promise<Task>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (task) => {
      qc.setQueryData(qk.task(taskId), task);
      return Promise.all([invalidate.taskWorkflow(qc, taskId), invalidate.taskChanged(qc, task.projectId)]);
    },
  });
}

export function useCreateTask(projectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTaskRequest) => unwrap(api.POST('/api/projects/{projectId}/tasks', { params: { path: { projectId } }, body })),
    onSuccess: () => invalidate.taskChanged(qc, projectId),
  });
}

export const useUpdateTask = (taskId: number) =>
  useTaskWrite(taskId, (body: UpdateTaskRequest) => unwrap(api.PUT('/api/tasks/{taskId}', { params: { path: { taskId } }, body })));

export const useChangeTaskStatus = (taskId: number) =>
  useTaskWrite(taskId, (body: { status: TaskStatus; note?: string; override?: boolean; version: number }) =>
    unwrap(api.PATCH('/api/tasks/{taskId}/status', { params: { path: { taskId } }, body })),
  );

export const useChangeAssignee = (taskId: number) =>
  useTaskWrite(taskId, (body: { assigneeId: string | null; version: number }) =>
    unwrap(api.PATCH('/api/tasks/{taskId}/assignee', { params: { path: { taskId } }, body })),
  );

export function useArchiveTask(taskId: number, projectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/tasks/{taskId}/archive', { params: { path: { taskId } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: qk.task(taskId) });
      return invalidate.taskChanged(qc, projectId);
    },
  });
}

export function useAddComment(taskId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => unwrap(api.POST('/api/tasks/{taskId}/comments', { params: { path: { taskId } }, body: { content } })),
    onSuccess: () => invalidate.comments(qc, taskId),
  });
}

export function useEditComment(taskId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, content }: { commentId: number; content: string }) =>
      unwrap(api.PUT('/api/comments/{commentId}', { params: { path: { commentId } }, body: { content } })),
    onSuccess: () => invalidate.comments(qc, taskId),
  });
}

export function useDeleteComment(taskId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commentId: number) => unwrap(api.DELETE('/api/comments/{commentId}', { params: { path: { commentId } } })),
    onSuccess: () => invalidate.comments(qc, taskId),
  });
}
