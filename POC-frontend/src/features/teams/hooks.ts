'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { invalidate } from 'lib/api/invalidate';
import { qk } from 'lib/api/query-keys';
import type { TeamRequest } from 'lib/api/types';

// Teams (US2, FR-015/016): GET/POST /api/projects/{id}/teams, GET/PUT /api/teams/{id},
// POST …/archive, POST/DELETE …/members. The project's team list lives in features/projects/hooks.

export function useTeam(teamId: number) {
  return useQuery({
    queryKey: qk.team(teamId),
    queryFn: () => unwrap(api.GET('/api/teams/{teamId}', { params: { path: { teamId } } })),
  });
}

export function useCreateTeam(projectId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TeamRequest) => unwrap(api.POST('/api/projects/{projectId}/teams', { params: { path: { projectId } }, body })),
    onSuccess: () => invalidate.teamChanged(qc, projectId),
  });
}

export function useUpdateTeam(projectId: number, teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TeamRequest & { version: number }) => unwrap(api.PUT('/api/teams/{teamId}', { params: { path: { teamId } }, body })),
    onSuccess: () => invalidate.teamChanged(qc, projectId, teamId),
  });
}

export function useArchiveTeam(projectId: number, teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/teams/{teamId}/archive', { params: { path: { teamId } } })),
    onSuccess: () => invalidate.teamChanged(qc, projectId, teamId),
  });
}

export function useAddTeamMember(projectId: number, teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => unwrap(api.POST('/api/teams/{teamId}/members', { params: { path: { teamId } }, body: { userId } })),
    onSuccess: () => invalidate.teamChanged(qc, projectId, teamId),
  });
}

export function useRemoveTeamMember(projectId: number, teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    /** Also removes the user from the project; `unassign` unassigns their open tasks instead of a 409. */
    mutationFn: ({ userId, unassign = false }: { userId: string; unassign?: boolean }) =>
      unwrap(
        api.DELETE('/api/teams/{teamId}/members/{userId}', {
          params: { path: { teamId, userId }, query: unassign ? { openTasks: 'unassign' } : undefined },
        }),
      ),
    onSuccess: () => invalidate.teamChanged(qc, projectId, teamId),
  });
}
