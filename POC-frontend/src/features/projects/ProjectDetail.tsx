'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdArchive, MdChevronLeft } from 'react-icons/md';
import type { ProjectDetail as Project, Role } from 'lib/api/types';
import { canSeeTimeSummary } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { ProjectTasks } from 'features/tasks/ProjectTasks';
import { ProjectTeams } from 'features/teams/ProjectTeams';
import { Badge, Card, EmptyState, QueryState, StatusBadge, TabPanel, Tabs } from 'components/ui';
import { useProject, useProjectMembers, useProjectTeams, useTimeSummary } from './hooks';
import { ProjectStatusControl } from './ProjectStatusControl';
import { ArchiveProjectButton } from './ArchiveProjectButton';

type Tab = 'overview' | 'tasks' | 'teams' | 'time';

/** `/projects/[projectId]` — tabs in searchParams (data-model.md §6). */
export function ProjectDetail({ projectId }: { projectId: number }) {
  const t = useTranslations('projects');
  const query = useProject(projectId);
  return (
    <QueryState query={query} notFound={{ backHref: '/projects', backLabel: t('detail.backToList') }}>
      {(project) => <Loaded project={project} />}
    </QueryState>
  );
}

function Loaded({ project }: { project: Project }) {
  const t = useTranslations('projects');
  const me = useCurrentUser();
  const teams = useProjectTeams(project.id);
  const url = useUrlState();
  const showTime = !!me && !!teams.data && canSeeTimeSummary(me, project, teams.data);
  const requested = url.get('tab') as Tab;
  const tab: Tab = requested === 'tasks' || requested === 'teams' || (requested === 'time' && showTime) ? requested : 'overview';
  const tabs = [
    { key: 'overview' as const, label: t('tabs.overview') },
    { key: 'tasks' as const, label: t('tabs.tasks') },
    { key: 'teams' as const, label: t('tabs.teams') },
    ...(showTime ? [{ key: 'time' as const, label: t('tabs.time') }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <Link href="/projects" className="inline-flex w-fit items-center gap-1 text-sm text-gray-600 hover:text-brand-500 dark:text-gray-400">
        <MdChevronLeft aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
        {t('detail.backToList')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">
              <span dir="ltr">{project.key}</span>
            </Badge>
            <StatusBadge kind="project" status={project.status} />
          </div>
          <h1 className="text-2xl font-bold text-navy-700 dark:text-white">
            <bdi>{project.name}</bdi>
          </h1>
        </div>
        {me && !project.isArchived && (
          <div className="flex flex-wrap gap-2">
            <ProjectStatusControl me={me} project={project} />
            <ArchiveProjectButton me={me} project={project} />
          </div>
        )}
      </div>

      {project.isArchived && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-300">
          <MdArchive aria-hidden="true" className="h-5 w-5 shrink-0" />
          {t('detail.archivedBanner')}
        </p>
      )}

      <Tabs items={tabs} value={tab} label={t('tabs.label')} onChange={(key) => url.set({ tab: key === 'overview' ? null : key })} />
      <TabPanel tabKey={tab}>
        {tab === 'overview' && <Overview project={project} />}
        {tab === 'tasks' && <ProjectTasks project={project} />}
        {tab === 'teams' && <ProjectTeams project={project} />}
        {tab === 'time' && <TimeTab projectId={project.id} />}
      </TabPanel>
    </div>
  );
}

function Overview({ project }: { project: Project }) {
  const t = useTranslations('projects');
  const fmt = useFormat();
  const members = useProjectMembers(project.id);
  const counts = project.taskCounts;
  const estimated = project.estimatedMinutes ?? 0;
  const logged = project.loggedMinutes ?? 0;
  const pct = estimated > 0 ? Math.min(100, Math.round((logged / estimated) * 100)) : 0;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <h2 className="mb-4 text-lg font-bold text-navy-700 dark:text-white">{t('detail.details')}</h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label={t('fields.manager')}>{project.projectManager ? <bdi>{project.projectManager.displayName}</bdi> : t('detail.noManager')}</Item>
          <Item label={t('detail.createdAt')}>{fmt.instant(project.createdAt)}</Item>
          {project.description && (
            <div className="sm:col-span-2">
              <Item label={t('fields.description')}>
                <span className="whitespace-pre-wrap">
                  <bdi>{project.description}</bdi>
                </span>
              </Item>
            </div>
          )}
        </dl>
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-bold text-navy-700 dark:text-white">{t('detail.effort')}</h2>
        <dl className="grid grid-cols-2 gap-4">
          <Item label={t('detail.estimated')}>{fmt.minutes(estimated)}</Item>
          <Item label={t('detail.logged')}>{fmt.minutes(logged)}</Item>
        </dl>
        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-navy-700"
          role="progressbar"
          aria-label={t('detail.effort')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
        </div>
        {counts && (
          <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
            {(['new', 'active', 'blocked', 'resolved', 'closed', 'overdue'] as const).map((k) => (
              <div key={k} className="rounded-xl bg-lightPrimary p-2 dark:bg-navy-700">
                <dt className="text-xs text-gray-600 dark:text-gray-400">{t(`detail.counts.${k}`)}</dt>
                <dd className="text-lg font-bold text-navy-700 dark:text-white">{fmt.number(counts[k])}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
      <Card className="lg:col-span-3">
        <h2 className="mb-4 text-lg font-bold text-navy-700 dark:text-white">{t('detail.members')}</h2>
        <QueryState query={members} isEmpty={(d) => d.length === 0} empty={<EmptyState title={t('detail.noMembers')} />}>
          {(data) => (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.map((m) => (
                <li key={m.user.id} className="flex flex-col rounded-xl border border-gray-100 px-3 py-2 dark:border-navy-700">
                  <bdi className="font-medium text-navy-700 dark:text-white">{m.user.displayName}</bdi>
                  <MemberRole role={m.role} teams={m.teams.map((x) => x.name)} />
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </Card>
    </div>
  );
}

function MemberRole({ role, teams }: { role: Role; teams: string[] }) {
  const tEnums = useTranslations('enums');
  return (
    <span className="text-xs text-gray-600 dark:text-gray-400">
      {tEnums(`role.${role}`)}
      {teams.length > 0 && (
        <>
          {' · '}
          <bdi>{teams.join(', ')}</bdi>
        </>
      )}
    </span>
  );
}

function Item({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-sm text-navy-700 dark:text-white">{children}</dd>
    </div>
  );
}

function TimeTab({ projectId }: { projectId: number }) {
  const t = useTranslations('projects.time');
  const fmt = useFormat();
  const summary = useTimeSummary(projectId, true);
  return (
    <QueryState query={summary} isEmpty={(d) => d.totalMinutes === 0} empty={<EmptyState title={t('empty')} />}>
      {(s) => (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <p className="text-sm text-gray-600 dark:text-gray-400">{t('total')}</p>
            <p className="text-2xl font-bold text-navy-700 dark:text-white">{fmt.minutes(s.totalMinutes)}</p>
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('byTask')}</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-xs text-gray-600 dark:text-gray-400">
                  <th className="py-2 text-start font-medium">{t('task')}</th>
                  <th className="py-2 text-end font-medium">{t('estimated')}</th>
                  <th className="py-2 text-end font-medium">{t('logged')}</th>
                </tr>
              </thead>
              <tbody>
                {s.byTask.map((r) => (
                  <tr key={r.taskId} className="border-t border-gray-100 dark:border-navy-700">
                    <td className="py-2">
                      <Link href={`/tasks/${r.taskId}`} className="font-mono text-brand-500 hover:underline dark:text-brand-200" dir="ltr">
                        {r.taskKey}
                      </Link>
                    </td>
                    <td className="py-2 text-end">{r.estimatedMinutes == null ? '—' : fmt.minutes(r.estimatedMinutes)}</td>
                    <td className="py-2 text-end">{fmt.minutes(r.loggedMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('byUser')}</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-600 dark:text-gray-400">
                  <th className="py-2 text-start font-medium">{t('user')}</th>
                  <th className="py-2 text-end font-medium">{t('logged')}</th>
                </tr>
              </thead>
              <tbody>
                {s.byUser.map((r) => (
                  <tr key={r.user.id} className="border-t border-gray-100 dark:border-navy-700">
                    <td className="py-2">
                      <bdi>{r.user.displayName}</bdi>
                    </td>
                    <td className="py-2 text-end">{fmt.minutes(r.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </QueryState>
  );
}
