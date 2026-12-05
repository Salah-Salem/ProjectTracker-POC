'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { invalidate } from 'lib/api/invalidate';
import { qk } from 'lib/api/query-keys';
import type { CreateProjectRequest, ProjectStatus } from 'lib/api/types';

export const PROJECT_PAGE_SIZE = 20;

export type ProjectFilters = { search?: string; status?: ProjectStatus; page?: number };

export function useProjects(filters: ProjectFilters) {
  return useQuery({
    queryKey: qk.projects(filters),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects', {
          params: { query: { search: filters.search || undefined, status: filters.status, page: filters.page ?? 1, pageSize: PROJECT_PAGE_SIZE } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useProject(projectId: number) {
  return useQuery({
    queryKey: qk.project(projectId),
    queryFn: () => unwrap(api.GET('/api/projects/{projectId}', { params: { path: { projectId } } })),
  });
}

export function useProjectMembers(projectId: number, enabled = true) {
  return useQuery({
    queryKey: qk.projectMembers(projectId),
    queryFn: () =>
      unwrap(api.GET('/api/projects/{projectId}/members', { params: { path: { projectId } } })),
    enabled,
  });
}

export function useProjectTeams(projectId: number, enabled = true) {
  return useQuery({
    queryKey: qk.projectTeams(projectId),
    queryFn: () => unwrap(api.GET('/api/projects/{projectId}/teams', { params: { path: { projectId } } })),
    enabled,
  });
}

export function useTimeSummary(projectId: number, enabled: boolean, range: { from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: qk.projectTimeSummary(projectId, range),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects/{projectId}/time-summary', {
          params: { path: { projectId }, query: { from: range.from || undefined, to: range.to || undefined } },
        }),
      ),
    enabled,
  });
}

/** Active users with the ProjectManager role, for the "New project" picker (Admin only). pageSize must stay within the API's MaxPageSize (100). */
export function useProjectManagers(enabled: boolean) {
  return useQuery({
    queryKey: ['users', { role: 'ProjectManager', isActive: true }],
    queryFn: () => unwrap(api.GET('/api/users', { params: { query: { role: 'ProjectManager', isActive: true, page: 1, pageSize: 100 } } })),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectRequest) => unwrap(api.POST('/api/projects', { body })),
    onSuccess: () => invalidate.projectCreated(qc),
  });
}

export function useChangeProjectStatus(projectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { status: ProjectStatus; override?: boolean; version: number }) =>
      unwrap(api.PATCH('/api/projects/{projectId}/status', { params: { path: { projectId } }, body })),
    onSuccess: (project) => {
      qc.setQueryData(qk.project(projectId), project);
      return invalidate.projectChanged(qc, projectId);
    },
  });
}

export function useArchiveProject(projectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/projects/{projectId}/archive', { params: { path: { projectId } } })),
    onSuccess: () => invalidate.projectChanged(qc, projectId),
  });
}
