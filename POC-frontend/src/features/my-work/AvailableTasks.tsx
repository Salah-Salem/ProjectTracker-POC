'use client';

import { useTranslations } from 'next-intl';
import { useUrlState } from 'lib/url-state';
import { Card, EmptyState, Pagination, QueryState } from 'components/ui';
import { TaskTable } from 'features/tasks/TaskTable';
import { MY_PAGE_SIZE, useAvailableTasks } from './hooks';
import { TakeTaskButton } from './TakeTaskButton';

/** `/my/available` — open tasks anyone on the team may take (data-model.md §6). */
export function AvailableTasks() {
  const t = useTranslations('myWork.available');
  const url = useUrlState();
  const query = useAvailableTasks(url.page);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('subtitle')}</p>
      </div>
      <Card className="p-0 sm:p-0">
        <QueryState query={query} isEmpty={(d) => (d.items ?? []).length === 0} empty={<EmptyState title={t('emptyTitle')} body={t('emptyBody')} />}>
          {(data) => (
            <>
              <TaskTable tasks={data.items ?? []} label={t('title')} showProject action={(task) => <TakeTaskButton task={task} />} />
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
