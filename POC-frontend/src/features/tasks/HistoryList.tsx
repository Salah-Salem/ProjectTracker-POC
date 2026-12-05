'use client';

import { useTranslations } from 'next-intl';
import type { HistoryEntry } from 'lib/api/types';
import { useFormat } from 'lib/use-format';
import { TASK_STATUSES } from 'lib/workflow';
import { EmptyState, QueryState } from 'components/ui';
import { useTaskHistory } from './hooks';

/** Status and assignment changes, oldest first (FR-017). */
export function HistoryList({ taskId }: { taskId: number }) {
  const t = useTranslations('tasks.history');
  const tEnums = useTranslations('enums');
  const fmt = useFormat();
  const query = useTaskHistory(taskId);
  const status = (v: string | null) => (v && (TASK_STATUSES as readonly string[]).includes(v) ? tEnums(`taskStatus.${v as 'New'}`) : (v ?? '—'));

  const describe = (e: HistoryEntry) => {
    const who = e.changedBy.displayName;
    if (e.kind === 'Status') return t('status', { who, from: status(e.oldValue), to: status(e.newValue) });
    if (!e.newValue) return t('unassigned', { who });
    return t('assigned', { who, to: e.newValue });
  };

  return (
    <QueryState query={query} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('empty')} />}>
      {(entries) => (
        <ol aria-label={t('title')} className="relative flex flex-col gap-4 border-s border-gray-200 ps-5 dark:border-navy-600">
          {[...entries]
            .sort((a, b) => a.changedAt.localeCompare(b.changedAt))
            .map((e, i) => (
              <li key={`${e.changedAt}-${i}`} className="relative">
                <span aria-hidden="true" className="absolute -start-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500" />
                <p className="text-sm text-navy-700 dark:text-white">{describe(e)}</p>
                {e.note && (
                  <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">
                    <bdi>{e.note}</bdi>
                  </p>
                )}
                <p className="text-xs text-gray-500">
                  <time dateTime={e.changedAt}>{fmt.instant(e.changedAt)}</time>
                </p>
              </li>
            ))}
        </ol>
      )}
    </QueryState>
  );
}
