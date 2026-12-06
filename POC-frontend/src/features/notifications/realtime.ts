'use client';

import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { HttpTransportType, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { qk } from 'lib/api/query-keys';
import type { Notification } from 'lib/api/types';
import { useToast } from 'components/ui';

/** Same-origin BFF passthrough to the service hub; the session cookie authenticates it. */
const HUB_URL = '/bff/hubs/notifications';
const RETRY_DELAYS_MS = [0, 2_000, 5_000, 10_000, 30_000, 60_000];

const TASK_ASSIGNMENT = new Set(['TaskAssigned', 'TaskReassigned', 'TaskUnassigned', 'TaskSelfAssigned']);

/** Refreshes the inbox plus whatever screen the notification is about. */
function refreshFor(qc: QueryClient, n: Notification) {
  const keys: (readonly unknown[])[] = [qk.notificationsAll()];
  if (n.relatedEntityType === 'Task') {
    keys.push(qk.task(n.relatedEntityId));
    if (n.type === 'TaskCommented') keys.push(qk.taskCommentsAll(n.relatedEntityId));
    if (TASK_ASSIGNMENT.has(n.type)) keys.push(qk.tasksAll(), qk.dashboardAll());
  } else {
    keys.push(qk.project(n.relatedEntityId), qk.projectsAll());
  }
  return Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/**
 * Keeps one SignalR connection open while the signed-in shell is mounted. Each push refreshes the
 * bell and the related caches and shows a toast; after a reconnect the inbox is refetched to catch
 * anything sent while offline.
 */
export function useNotificationStream() {
  const qc = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const connection = new HubConnectionBuilder()
      .withUrl(HUB_URL, {
        // EventSource streams through the BFF; long polling is the fallback.
        transport: HttpTransportType.ServerSentEvents | HttpTransportType.LongPolling,
        headers: { 'X-PT-Client': 'web' },
        withCredentials: true,
      })
      .withAutomaticReconnect(RETRY_DELAYS_MS)
      .configureLogging(process.env.NODE_ENV === 'development' ? LogLevel.Warning : LogLevel.None)
      .build();

    connection.on('NotificationReceived', (n: Notification) => {
      void refreshFor(qc, n);
      toast.info('notifications.received', { title: n.title });
    });
    connection.onreconnected(() => void qc.invalidateQueries({ queryKey: qk.notificationsAll() }));
    // Automatic reconnect gave up: fall back to our own start loop.
    connection.onclose(() => schedule());

    const start = async () => {
      if (disposed || connection.state !== HubConnectionState.Disconnected) return;
      try {
        await connection.start();
        attempt = 0;
        void qc.invalidateQueries({ queryKey: qk.notificationsAll() });
      } catch {
        schedule();
      }
    };

    function schedule() {
      if (disposed) return;
      clearTimeout(retryTimer);
      const delay = RETRY_DELAYS_MS[Math.min(++attempt, RETRY_DELAYS_MS.length - 1)];
      retryTimer = setTimeout(() => void start(), delay);
    }

    void start();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      void connection.stop();
    };
    // `toast` is a fresh object each render; the store's push is stable, so connect once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc]);
}
