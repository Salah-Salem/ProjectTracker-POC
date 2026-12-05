'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdSearch } from 'react-icons/md';
import { PRIORITIES, type Member, type Team } from 'lib/api/types';
import type { useUrlState } from 'lib/url-state';
import { TASK_STATUSES } from 'lib/workflow';
import { Button, Card, DateFilter, Input, Select } from 'components/ui';
import type { TaskFilters as Filters } from './hooks';
import { TASK_FILTER_KEYS } from './url-filters';

const DEBOUNCE_MS = 300;

/** Reads and writes the task filters in searchParams (data-model.md §6). */
export function TaskFilters({
  filters,
  url,
  teams,
  members,
}: {
  filters: Filters;
  url: ReturnType<typeof useUrlState>;
  teams: Team[];
  members: Member[];
}) {
  const t = useTranslations('tasks.filters');
  const tEnums = useTranslations('enums');
  const tc = useTranslations('common');
  const [term, setTerm] = useState(filters.search ?? '');
  const current = filters.search ?? '';
  useEffect(() => {
    if (term === current) return;
    const id = setTimeout(() => url.set({ search: term.trim() }), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [term, current, url]);

  const toggle = (key: 'status' | 'priority', value: string, on: boolean) => {
    const list = (key === 'status' ? filters.status : filters.priority) ?? [];
    url.set({ [key]: on ? [...list, value] : list.filter((v) => v !== value) });
  };
  const clear = () => {
    setTerm('');
    url.set(Object.fromEntries(TASK_FILTER_KEYS.map((k) => [k, null])));
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 lg:col-span-2 dark:text-white">
          {t('search')}
          <span className="relative">
            <MdSearch aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <Input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('searchPlaceholder')} className="ps-10" />
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('team')}
          <Select value={filters.teamId ? String(filters.teamId) : ''} onChange={(e) => url.set({ teamId: e.target.value })}>
            <option value="">{t('allTeams')}</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('assignee')}
          <Select value={filters.assigneeId ?? ''} onChange={(e) => url.set({ assigneeId: e.target.value })}>
            <option value="">{t('anyone')}</option>
            <option value="me">{t('me')}</option>
            <option value="none">{tc('unassigned')}</option>
            {members.map((m) => (
              <option key={m.user.id} value={m.user.id}>
                {m.user.displayName}
              </option>
            ))}
          </Select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
            {t('dueFrom')}
            <DateFilter value={filters.dueFrom ?? ''} onCommit={(v) => url.set({ dueFrom: v })} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
            {t('dueTo')}
            <DateFilter value={filters.dueTo ?? ''} onCommit={(v) => url.set({ dueTo: v })} />
          </label>
        </div>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <fieldset className="flex-1">
          <legend className="mb-1.5 text-sm font-medium text-navy-700 dark:text-white">{t('status')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {TASK_STATUSES.map((s) => (
              <label key={s} className="flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={!!filters.status?.includes(s)} onChange={(e) => toggle('status', s, e.target.checked)} />
                {tEnums(`taskStatus.${s}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-navy-700 dark:text-white">{t('priority')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {PRIORITIES.map((p) => (
              <label key={p} className="flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={!!filters.priority?.includes(p)} onChange={(e) => toggle('priority', p, e.target.checked)} />
                {tEnums(`priority.${p}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <Button variant="ghost" size="sm" onClick={clear}>
          {tc('clearFilters')}
        </Button>
      </div>
    </Card>
  );
}
