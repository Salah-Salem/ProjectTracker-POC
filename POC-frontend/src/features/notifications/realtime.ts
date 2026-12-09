'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { qk } from 'lib/api/query-keys';
import type { Notification } from 'lib/api/types';
import { useToastStore } from 'stores/StoreProvider';
import { subscribe } from './connection';
import { useNotificationText } from './text';

const TASK_ASSIGNMENT = new Set(['TaskAssigned', 'TaskReassigned', 'TaskUnassigned', 'TaskSelfAssigned']);

/** Refreshes the inbox plus whatever screen the notification is about. */
function refreshFor(qc: QueryClient, n: Notification) {
  const keys: (readonly unknown[])[] = [qk.notificationsAll()];
  if (n.relatedEntityType === 'Task') {
    keys.push(qk.task(n.relatedEntityId));
    if (n.type === 'TaskCommented' || n.type === 'TaskMentioned') keys.push(qk.taskCommentsAll(n.relatedEntityId));
    if (TASK_ASSIGNMENT.has(n.type)) keys.push(qk.tasksAll(), qk.dashboardAll());
  } else {
    keys.push(qk.project(n.relatedEntityId), qk.projectsAll());
  }
  return Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
}

/**
 * Listens to the shared notification socket while mounted: each push refreshes the bell and
 * the related caches and shows a toast; a (re)connect refetches the inbox to catch up.
 */
export function useNotificationStream() {
  const qc = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  // Read through a ref so a language switch does not resubscribe.
  const describe = useNotificationText();
  const describeRef = useRef(describe);
  useEffect(() => {
    describeRef.current = describe;
  });

  useEffect(
    () =>
      subscribe({
        onNotification: (n) => {
          void refreshFor(qc, n);
          pushToast({ kind: 'info', messageKey: 'notifications.received', values: { title: describeRef.current(n).title } });
        },
        onConnected: () => void qc.invalidateQueries({ queryKey: qk.notificationsAll() }),
        // The unread-count refetch gets the same 401 and the global handler signs the user out.
        onSessionEnded: () => void qc.invalidateQueries({ queryKey: qk.unreadNotifications() }),
      }),
    [qc, pushToast],
  );
}
