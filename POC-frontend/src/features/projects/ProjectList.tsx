'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdAdd, MdSearch } from 'react-icons/md';
import { PROJECT_STATUSES, type ProjectStatus } from 'lib/api/types';
import { canCreateProject } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useCurrentUser } from 'features/auth/me';
import { Card, EmptyState, Input, Pagination, QueryState, Select, StatusBadge } from 'components/ui';
import { PROJECT_PAGE_SIZE, useProjects } from './hooks';

const SEARCH_DEBOUNCE_MS = 300;

export function ProjectList() {
  const t = useTranslations('projects');
  const tEnums = useTranslations('enums');
  const url = useUrlState();
  const me = useCurrentUser();
  const status = PROJECT_STATUSES.includes(url.get('status') as ProjectStatus) ? (url.get('status') as ProjectStatus) : undefined;
  const search = url.get('search');
  const query = useProjects({ search, status, page: url.page });

  const [term, setTerm] = useState(search);
  useEffect(() => {
    if (term === search) return;
    const id = setTimeout(() => url.set({ search: term.trim() }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [term, search, url]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('list.title')}</h1>
        {me && canCreateProject(me) && (
          <Link href="/projects/new" className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600">
            <MdAdd aria-hidden="true" className="h-5 w-5" />
            {t('list.newProject')}
          </Link>
        )}
      </div>

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('list.search')}
          <span className="relative">
            <MdSearch aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <Input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('list.searchPlaceholder')} className="ps-10" />
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 sm:w-56 dark:text-white">
          {t('list.status')}
          <Select value={status ?? ''} onChange={(e) => url.set({ status: e.target.value })}>
            <option value="">{t('list.allStatuses')}</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {tEnums(`projectStatus.${s}`)}
              </option>
            ))}
          </Select>
        </label>
      </Card>

      <Card className="p-0 sm:p-0">
        <QueryState
          query={query}
          isEmpty={(d) => (d.items ?? []).length === 0}
          empty={<EmptyState title={t('list.emptyTitle')} body={search || status ? t('list.emptyFiltered') : t('list.emptyBody')} />}
        >
          {(data) => (
            <>
              <div role="table" aria-label={t('list.title')} className="w-full">
                <div role="rowgroup" className="hidden border-b border-gray-100 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 md:grid md:grid-cols-[6rem_1fr_8rem_12rem] md:gap-4 dark:border-navy-700">
                  <div role="row" className="contents">
                    <span role="columnheader">{t('fields.key')}</span>
                    <span role="columnheader">{t('fields.name')}</span>
                    <span role="columnheader">{t('fields.status')}</span>
                    <span role="columnheader">{t('fields.manager')}</span>
                  </div>
                </div>
                <div role="rowgroup">
                  {(data.items ?? []).map((p) => (
                    <div
                      key={p.id}
                      role="row"
                      data-row
                      className="relative grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 border-b border-gray-100 px-5 py-4 last:border-b-0 hover:bg-lightPrimary md:grid-cols-[6rem_1fr_8rem_12rem] md:gap-4 dark:border-navy-700 dark:hover:bg-navy-700/40"
                    >
                      <span role="cell" className="font-mono text-sm font-semibold text-gray-600 dark:text-gray-300" dir="ltr">
                        {p.key}
                      </span>
                      <span role="cell" className="min-w-0">
                        <Link href={`/projects/${p.id}`} className="font-medium text-navy-700 after:absolute after:inset-0 hover:text-brand-500 dark:text-white">
                          <bdi>{p.name}</bdi>
                        </Link>
                      </span>
                      <span role="cell" className="col-span-2 md:col-span-1">
                        <StatusBadge kind="project" status={p.status} />
                      </span>
                      <span role="cell" className="truncate text-sm text-gray-600 dark:text-gray-300">
                        {p.projectManager ? <bdi>{p.projectManager.displayName}</bdi> : t('detail.noManager')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="px-5 pb-4">
                <Pagination page={url.page} pageSize={PROJECT_PAGE_SIZE} total={data.totalCount} onChange={(page) => url.set({ page })} />
              </div>
            </>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
