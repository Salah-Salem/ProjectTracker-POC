'use client';

import { useTranslations } from 'next-intl';
import { MdClose } from 'react-icons/md';
import { PRIORITIES } from 'lib/api/types';
import { TASK_STATUSES } from 'lib/workflow';
import type { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { Button, Card, DateFilter, Select } from 'components/ui';
import { useProjectMembers, useProjectTeams } from 'features/projects/hooks';
import { useFilterProjects, type DashboardFilters as Filters } from './hooks';
import { clearDashboardFilters } from './url-filters';

type Url = ReturnType<typeof useUrlState>;

/** Filters for every card and chart at once, in searchParams (FR-024, data-model.md §6). */
export function DashboardFilters({ filters, url, range }: { filters: Filters; url: Url; range: { from: string; to: string } }) {
  const t = useTranslations('dashboard.filters');
  const tEnums = useTranslations('enums');
  const fmt = useFormat();
  const projects = useFilterProjects();
  const projectId = filters.projectId ?? 0;
  const teams = useProjectTeams(projectId, projectId > 0);
  const members = useProjectMembers(projectId, projectId > 0);

  const projectName = projects.data?.items?.find((p) => p.id === filters.projectId)?.name ?? (filters.projectId ? `#${filters.projectId}` : '');
  const teamName = teams.data?.find((tm) => tm.id === filters.teamId)?.name ?? (filters.teamId ? `#${filters.teamId}` : '');
  const assigneeName = members.data?.find((m) => m.user.id === filters.assigneeId)?.user.displayName ?? filters.assigneeId ?? '';

  const chips: { key: string; label: string; clear: Record<string, null> }[] = [];
  if (filters.from || filters.to) chips.push({ key: 'range', label: t('chip.range', { from: fmt.date(range.from), to: fmt.date(range.to) }), clear: { from: null, to: null } });
  if (filters.projectId) chips.push({ key: 'projectId', label: t('chip.project', { name: projectName }), clear: { projectId: null, teamId: null, assigneeId: null } });
  if (filters.teamId) chips.push({ key: 'teamId', label: t('chip.team', { name: teamName }), clear: { teamId: null } });
  if (filters.assigneeId) chips.push({ key: 'assigneeId', label: t('chip.assignee', { name: assigneeName }), clear: { assigneeId: null } });
  if (filters.status) chips.push({ key: 'status', label: t('chip.status', { name: tEnums(`taskStatus.${filters.status}`) }), clear: { status: null } });
  if (filters.priority) chips.push({ key: 'priority', label: t('chip.priority', { name: tEnums(`priority.${filters.priority}`) }), clear: { priority: null } });

  const label = 'flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white';
  return (
    <Card className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        <label className={label}>
          {t('from')}
          <DateFilter value={range.from} max={range.to} onCommit={(v) => url.set({ from: v })} />
        </label>
        <label className={label}>
          {t('to')}
          <DateFilter value={range.to} min={range.from} onCommit={(v) => url.set({ to: v })} />
        </label>
        <label className={label}>
          {t('project')}
          <Select value={filters.projectId ? String(filters.projectId) : ''} onChange={(e) => url.set({ projectId: e.target.value, teamId: null, assigneeId: null })}>
            <option value="">{t('allProjects')}</option>
            {(projects.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.key} — {p.name}
              </option>
            ))}
          </Select>
        </label>
        <label className={label}>
          {t('team')}
          <Select value={filters.teamId ? String(filters.teamId) : ''} disabled={!projectId} title={projectId ? undefined : t('pickProjectFirst')} onChange={(e) => url.set({ teamId: e.target.value })}>
            <option value="">{t('allTeams')}</option>
            {(teams.data ?? []).map((tm) => (
              <option key={tm.id} value={tm.id}>
                {tm.name}
              </option>
            ))}
          </Select>
        </label>
        <label className={label}>
          {t('assignee')}
          <Select value={filters.assigneeId ?? ''} disabled={!projectId} title={projectId ? undefined : t('pickProjectFirst')} onChange={(e) => url.set({ assigneeId: e.target.value })}>
            <option value="">{t('anyone')}</option>
            {(members.data ?? []).map((m) => (
              <option key={m.user.id} value={m.user.id}>
                {m.user.displayName}
              </option>
            ))}
          </Select>
        </label>
        <label className={label}>
          {t('status')}
          <Select value={filters.status ?? ''} onChange={(e) => url.set({ status: e.target.value })}>
            <option value="">{t('anyStatus')}</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {tEnums(`taskStatus.${s}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className={label}>
          {t('priority')}
          <Select value={filters.priority ?? ''} onChange={(e) => url.set({ priority: e.target.value })}>
            <option value="">{t('anyPriority')}</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {tEnums(`priority.${p}`)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label={t('active')} role="group">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => url.set(c.clear)}
              aria-label={t('remove', { filter: c.label })}
              className="flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100 dark:bg-navy-700 dark:text-white dark:hover:bg-navy-600"
            >
              <bdi>{c.label}</bdi>
              <MdClose aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={() => url.set(clearDashboardFilters())}>
            {t('clearAll')}
          </Button>
        </div>
      )}
    </Card>
  );
}
