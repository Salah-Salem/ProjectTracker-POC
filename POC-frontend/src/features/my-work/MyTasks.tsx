'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useUrlState } from 'lib/url-state';
import { Card, EmptyState, Pagination, QueryState } from 'components/ui';
import { TaskTable } from 'features/tasks/TaskTable';
import { MY_PAGE_SIZE, useMyTasks } from './hooks';

/** `/my/tasks` — tasks assigned to me across projects (data-model.md §6). */
export function MyTasks() {
  const t = useTranslations('myWork');
  const url = useUrlState();
  const includeDone = url.get('includeDone') === 'true';
  const query = useMyTasks(includeDone, url.page);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('myTasks.title')}</h1>
        <label className="flex items-center gap-2 text-sm text-navy-700 dark:text-white">
          <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={includeDone} onChange={(e) => url.set({ includeDone: e.target.checked })} />
          {t('myTasks.includeDone')}
        </label>
      </div>
      <Card className="p-0 sm:p-0">
        <QueryState
          query={query}
          isEmpty={(d) => (d.items ?? []).length === 0}
          empty={
            <EmptyState
              title={t('myTasks.emptyTitle')}
              body={t('myTasks.emptyBody')}
              action={
                <Link href="/my/available" className="text-sm font-medium text-brand-500 hover:underline dark:text-brand-200">
                  {t('myTasks.browseAvailable')}
                </Link>
              }
            />
          }
        >
          {(data) => (
            <>
              <TaskTable tasks={data.items ?? []} label={t('myTasks.title')} showProject />
              <div className="px-5 pb-4">
                <Pagination page={url.page} pageSize={MY_PAGE_SIZE} total={data.totalCount} onChange={(page) => url.set({ page })} />
              </div>
            </>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
