'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdAdd } from 'react-icons/md';
import type { ProjectDetail } from 'lib/api/types';
import { canCreateTask } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useCurrentUser } from 'features/auth/me';
import { useProjectMembers, useProjectTeams } from 'features/projects/hooks';
import { Button, Card, EmptyState, Pagination, QueryState } from 'components/ui';
import { TASK_PAGE_SIZE, useProjectTasks } from './hooks';
import { TaskFilters } from './TaskFilters';
import { TaskTable } from './TaskTable';
import { TASK_FILTER_KEYS, hasTaskFilters, readTaskFilters } from './url-filters';

/** The Tasks tab of a project (FR-013): filters, sortable table, paging, "New task". */
export function ProjectTasks({ project }: { project: ProjectDetail }) {
  const t = useTranslations('tasks');
  const tc = useTranslations('common');
  const url = useUrlState();
  const me = useCurrentUser();
  const teams = useProjectTeams(project.id);
  const members = useProjectMembers(project.id);
  const filters = readTaskFilters(url);
  const query = useProjectTasks(project.id, filters);
  const filtered = hasTaskFilters(filters);

  return (
    <div className="flex flex-col gap-4">
      {me && teams.data && canCreateTask(me, project, teams.data) && (
        <div className="flex justify-end">
          <Link
            href={`/projects/${project.id}/tasks/new`}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
          >
            <MdAdd aria-hidden="true" className="h-5 w-5" />
            {t('list.newTask')}
          </Link>
        </div>
      )}
      <TaskFilters filters={filters} url={url} teams={teams.data ?? []} members={members.data ?? []} />
      <Card className="p-0 sm:p-0">
        <QueryState
          query={query}
          isEmpty={(d) => (d.items ?? []).length === 0}
          empty={
            <EmptyState
              title={filtered ? t('list.emptyFilteredTitle') : t('list.emptyTitle')}
              body={filtered ? undefined : t('list.emptyBody')}
              action={
                filtered ? (
                  <Button variant="secondary" onClick={() => url.set(Object.fromEntries(TASK_FILTER_KEYS.map((k) => [k, null])))}>
                    {tc('clearFilters')}
                  </Button>
                ) : undefined
              }
            />
          }
        >
          {(data) => (
            <>
              <TaskTable tasks={data.items ?? []} label={t('list.title')} sort={filters.sort} onSort={(sort) => url.set({ sort })} />
              <div className="px-5 pb-4">
                <Pagination page={url.page} pageSize={TASK_PAGE_SIZE} total={data.totalCount} onChange={(page) => url.set({ page })} />
              </div>
            </>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
