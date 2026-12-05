'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail, Task } from 'lib/api/types';
import { canEditTimeLog, type Me } from 'lib/permissions';
import { useFormat } from 'lib/use-format';
import { Button, Card, EmptyState, QueryState } from 'components/ui';
import { useTaskTimeLogs } from './hooks';
import { LogTimeDialog } from './LogTimeDialog';
import { TimeEntryActions } from './TimeEntryActions';

/** The task page's time section (FR-020, FR-022): "Log time" and the entries. */
export function TaskTimeLogs({ task, project, me }: { task: Task; project: ProjectDetail; me: Me }) {
  const t = useTranslations('time');
  const fmt = useFormat();
  const query = useTaskTimeLogs(task.id);
  const [open, setOpen] = useState(false);
  const now = new Date();
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-navy-700 dark:text-white">{t('task.title')}</h2>
        {!project.isArchived && <Button onClick={() => setOpen(true)}>{t('task.logTime')}</Button>}
      </div>
      <QueryState query={query} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('task.empty')} />}>
        {(logs) => (
          <ul aria-label={t('task.entries')} className="flex flex-col divide-y divide-gray-100 dark:divide-navy-700">
            {[...logs]
              .sort((a, b) => b.workDate.localeCompare(a.workDate) || b.createdAt.localeCompare(a.createdAt))
              .map((log) => (
                <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="text-sm text-navy-700 dark:text-white">
                      <bdi className="font-medium">{log.user.displayName}</bdi>
                      <span className="mx-2 text-gray-400">·</span>
                      {fmt.date(log.workDate)}
                      <span className="mx-2 text-gray-400">·</span>
                      <strong>{fmt.minutes(log.durationMinutes)}</strong>
                    </p>
                    {log.description && (
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        <bdi>{log.description}</bdi>
                      </p>
                    )}
                  </div>
                  {!project.isArchived && canEditTimeLog(me, log, now) && <TimeEntryActions entry={log} />}
                </li>
              ))}
          </ul>
        )}
      </QueryState>
      <LogTimeDialog open={open} onClose={() => setOpen(false)} taskId={task.id} projectId={task.projectId} />
    </Card>
  );
}
