'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from 'lib/api/client';
import { qk } from 'lib/api/query-keys';

export const INBOX_PAGE_SIZE = 10;

/** The newest notifications for the bell's panel; only fetched while the panel is open. */
export function useInbox(enabled: boolean) {
  return useQuery({
    queryKey: qk.notifications({ pageSize: INBOX_PAGE_SIZE }),
    queryFn: () => unwrap(api.GET('/api/notifications', { params: { query: { page: 1, pageSize: INBOX_PAGE_SIZE } } })),
    enabled,
  });
}

/** Unread badge. Real-time pushes invalidate it; the slow poll only covers a dropped connection. */
export function useUnreadCount() {
  return useQuery({
    queryKey: qk.unreadNotifications(),
    queryFn: () => unwrap(api.GET('/api/notifications/unread-count')),
    refetchInterval: 5 * 60_000,
  });
}

const refreshInbox = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: qk.notificationsAll() });

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: number) =>
      unwrap(api.PATCH('/api/notifications/{notificationId}/read', { params: { path: { notificationId } } })),
    onSettled: () => refreshInbox(qc),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.PATCH('/api/notifications/read-all')),
    onSettled: () => refreshInbox(qc),
  });
}
