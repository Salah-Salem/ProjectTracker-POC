'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';
import type { Role } from 'lib/api/types';

// Admin user management: GET/POST /api/users, PUT/DELETE /api/users/{id}, PATCH …/status, POST …/invitation.
export const USER_PAGE_SIZE = 10;
export type UserFilters = { search?: string; role?: Role; isActive?: boolean; page?: number };
export type InviteValues = { email: string; firstName: string; lastName: string; jobTitle?: string; role: Role };
export type EditValues = { firstName: string; lastName: string; displayName: string; jobTitle?: string | null; role: Role };

export function useUsers(filters: UserFilters) {
  return useQuery({
    queryKey: qk.users(filters),
    queryFn: () =>
      unwrap(
        api.GET('/api/users', {
          params: { query: { search: filters.search || undefined, role: filters.role, isActive: filters.isActive, page: filters.page ?? 1, pageSize: USER_PAGE_SIZE } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

/** Active non-Admin users an Admin/PM can assign work to (GET /api/users/assignable; 403 for anyone else). */
export function useAssignableUsers(enabled: boolean) {
  return useQuery({
    queryKey: qk.assignableUsers(),
    queryFn: () => unwrap(api.GET('/api/users/assignable')),
    enabled,
    staleTime: 60_000,
  });
}

/** Every user mutation refreshes the list; role and status changes can affect `me` too. */
function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: qk.usersAll() }), qc.invalidateQueries({ queryKey: qk.me() })]);
}

export function useInviteUser() {
  const done = useInvalidateUsers();
  return useMutation({
    mutationFn: (body: InviteValues) => unwrap(api.POST('/api/users', { body: { ...body, jobTitle: body.jobTitle || undefined } })),
    onSuccess: done,
  });
}

export function useEditUser(id: string) {
  const done = useInvalidateUsers();
  return useMutation({
    mutationFn: (body: EditValues) => unwrap(api.PUT('/api/users/{id}', { params: { path: { id } }, body: { ...body, jobTitle: body.jobTitle || undefined } })),
    onSuccess: done,
  });
}

export function useSetUserActive(id: string) {
  const done = useInvalidateUsers();
  return useMutation({
    mutationFn: (isActive: boolean) => unwrap(api.PATCH('/api/users/{id}/status', { params: { path: { id } }, body: { isActive } })),
    onSuccess: done,
  });
}

export function useResendInvitation(id: string) {
  return useMutation({ mutationFn: () => unwrap(api.POST('/api/users/{id}/invitation', { params: { path: { id } } })) });
}

export function useDeleteUser(id: string) {
  const done = useInvalidateUsers();
  return useMutation({ mutationFn: () => unwrap(api.DELETE('/api/users/{id}', { params: { path: { id } } })), onSuccess: done });
}
