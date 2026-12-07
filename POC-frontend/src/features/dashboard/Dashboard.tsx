'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MdChevronRight } from 'react-icons/md';
import type { ChartData, DashboardSummary, ProjectStatus, TaskStatus } from 'lib/api/types';
import { addDays, utcToday } from 'lib/dates';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { TASK_STATUSES, isOpenTaskStatus } from 'lib/workflow';
import { PROJECT_STATUS_LOOK, TASK_STATUS_LOOK } from 'lib/status-theme';
import { Card, EmptyState, PriorityBadge, QueryState, Skeleton, StatusBadge } from 'components/ui';
import { StatusDistribution } from 'components/ui/StatusDistribution';
import { BarChart } from 'components/charts/BarChart';
import { LineChart } from 'components/charts/LineChart';
import { ChartCard } from 'components/charts/ChartCard';
import { useDashboardChart, useDashboardSummary, type ChartEndpoint, type DashboardFilters as Filters } from './hooks';
import { DashboardFilters } from './DashboardFilters';
import { readDashboardFilters } from './url-filters';

const DEFAULT_RANGE_DAYS = 30; // the service's default: the last 30 days up to today
const OPEN: TaskStatus[] = TASK_STATUSES.filter(isOpenTaskStatus);
const PERSONAL_CHARTS: ChartEndpoint[] = ['tasks-by-status', 'tasks-by-priority', 'time-summary'];
const MANAGER_CHARTS: ChartEndpoint[] = ['projects-by-status', 'tasks-by-status', 'tasks-by-priority', 'workload', 'effort', 'overdue-by-project'];
const SERIES_KEYS: Record<string, string> = {
  Projects: 'projects',
  Tasks: 'tasks',
  'Open tasks': 'openTasks',
  Estimated: 'estimated',
  Logged: 'logged',
  'Overdue tasks': 'overdueTasks',
  Minutes: 'minutes',
};
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** `/dashboard` — role-scoped cards and charts using the service's figures unchanged (FR-023, FR-024). */
export function Dashboard() {
  const t = useTranslations('dashboard');
  const tEnums = useTranslations('enums');
  const url = useUrlState();
  const filters = readDashboardFilters(url);
  const to = filters.to ?? utcToday();
  const range = { from: filters.from ?? addDays(to, -DEFAULT_RANGE_DAYS), to };
  const summary = useDashboardSummary(filters);
  const scope = summary.data?.scope;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
        {scope && <p className="text-sm text-gray-600 dark:text-gray-400">{t('scope', { scope: tEnums(`dashboardScope.${scope}`) })}</p>}
      </div>
      <DashboardFilters filters={filters} url={url} range={range} />
      <QueryState query={summary} loading={<CardsSkeleton />}>
        {(data) => (
          <>
            <SummaryCards data={data} filters={filters} />
            <PersonalPanel data={data} />
          </>
        )}
      </QueryState>
      {scope && <Charts filters={filters} charts={scope === 'Personal' ? PERSONAL_CHARTS : MANAGER_CHARTS} />}
    </div>
  );
}

function CardsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28 w-full rounded-2xl" />
      ))}
    </div>
  );
}

function Stat({ title, value, children, href, testId }: { title: string; value: ReactNode; children?: ReactNode; href?: string; testId?: string }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-sm font-medium text-gray-600 dark:text-gray-400">{title}</h2>
        {href && <MdChevronRight aria-hidden="true" className="h-5 w-5 text-gray-400 rtl:-scale-x-100" />}
      </div>
      <p className="text-3xl font-bold tabular-nums text-navy-700 dark:text-white" data-testid={testId}>
        {value}
      </p>
      {children}
    </>
  );
  const cls = 'flex h-full flex-col gap-2';
  return (
    <Card className={href ? 'transition hover:ring-2 hover:ring-brand-200 dark:hover:ring-navy-600' : undefined}>
      {href ? (
        <Link href={href} className={cls}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </Card>
  );
}

function Breakdown({ items }: { items: { label: string; value: number; emphasis?: boolean }[] }) {
  const fmt = useFormat();
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3">
      {items.map((i) => (
        <div key={i.label} className="flex justify-between gap-1">
          <dt className={i.emphasis ? 'font-medium text-red-700 dark:text-red-300' : 'text-gray-600 dark:text-gray-400'}>{i.label}</dt>
          <dd className="tabular-nums text-navy-700 dark:text-white">{fmt.number(i.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where the "Overdue" card leads: the project's open tasks due before today, or my tasks. */
function overdueHref(filters: Filters): string {
  if (!filters.projectId) return '/my/tasks';
  const q = new URLSearchParams({ tab: 'tasks', dueTo: addDays(utcToday(), -1), sort: 'dueDate' });
  OPEN.forEach((s) => q.append('status', s));
  return `/projects/${filters.projectId}?${q}`;
}

function SummaryCards({ data, filters }: { data: DashboardSummary; filters: Filters }) {
  const t = useTranslations('dashboard.cards');
  const tEnums = useTranslations('enums.projectStatus');
  const fmt = useFormat();
  const { projects, tasks } = data;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {data.scope !== 'Personal' && (
        <Stat title={t('projects')} value={fmt.number(projects.total)} testId="card-projects">
          <Breakdown
            items={[
              { label: tEnums('New'), value: projects.new },
              { label: tEnums('Active'), value: projects.active },
              { label: tEnums('Resolved'), value: projects.resolved },
              { label: tEnums('Closed'), value: projects.closed },
            ]}
          />
        </Stat>
      )}
      <Stat title={t('tasks')} value={fmt.number(tasks.total)} testId="card-tasks">
        <StatusDistribution
          label={t('statusSplit')}
          counts={{ New: tasks.new, ToDo: tasks.toDo, Active: tasks.active, Resolved: tasks.resolved, Closed: tasks.closed }}
        />
      </Stat>
      <Stat title={t('overdue')} value={fmt.number(tasks.overdue)} href={overdueHref(filters)} testId="card-overdue">
        <p className="text-xs text-gray-600 dark:text-gray-400">{t('overdueHint')}</p>
      </Stat>
      <Stat title={t('assignedToMe')} value={fmt.number(tasks.assignedToMe)} href="/my/tasks" testId="card-assigned">
        <p className="text-xs text-gray-600 dark:text-gray-400">{t('assignedHint')}</p>
      </Stat>
    </div>
  );
}

/** Every role: my upcoming deadlines and the time I logged in the range (US7 AS2). */
function PersonalPanel({ data }: { data: DashboardSummary }) {
  const t = useTranslations('dashboard.personal');
  const fmt = useFormat();
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Stat title={t('logged')} value={fmt.minutes(data.loggedMinutesInRange)} href="/my/time" testId="card-logged" />
      <Card className="lg:col-span-2">
        <section aria-labelledby="upcoming-heading" className="flex flex-col gap-3">
          <h2 id="upcoming-heading" className="text-base font-bold text-navy-700 dark:text-white">
            {t('upcoming')}
          </h2>
          {data.upcomingDeadlines.length === 0 ? (
            <EmptyState title={t('upcomingEmpty')} />
          ) : (
            <ul className="flex flex-col divide-y divide-gray-100 dark:divide-navy-700">
              {data.upcomingDeadlines.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/tasks/${task.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-navy-700 hover:underline dark:text-white">
                    <span dir="ltr" className="me-2 text-xs text-gray-500">
                      {task.key}
                    </span>
                    <bdi>{task.title}</bdi>
                  </Link>
                  <span className="flex items-center gap-2">
                    <StatusBadge kind="task" status={task.status} />
                    <PriorityBadge priority={task.priority} />
                    <span className="text-xs text-gray-600 dark:text-gray-400">{fmt.date(task.dueDate)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Card>
    </div>
  );
}

function Charts({ filters, charts }: { filters: Filters; charts: ChartEndpoint[] }) {
  const on = (e: ChartEndpoint) => charts.includes(e);
  // Hooks are called unconditionally; charts outside the scope are never requested.
  const q = {
    'projects-by-status': useDashboardChart('projects-by-status', filters, on('projects-by-status')),
    'tasks-by-status': useDashboardChart('tasks-by-status', filters, on('tasks-by-status')),
    'tasks-by-priority': useDashboardChart('tasks-by-priority', filters, on('tasks-by-priority')),
    workload: useDashboardChart('workload', filters, on('workload')),
    effort: useDashboardChart('effort', filters, on('effort')),
    'overdue-by-project': useDashboardChart('overdue-by-project', filters, on('overdue-by-project')),
    'time-summary': useDashboardChart('time-summary', filters, on('time-summary')),
  };
  const t = useTranslations('dashboard');
  const tEnums = useTranslations('enums');
  const fmt = useFormat();
  const tu = useTranslations('common.units');

  const series = (name: string) => (SERIES_KEYS[name] ? t(`series.${SERIES_KEYS[name]}`) : name);
  const count = (v: number) => fmt.number(v);
  const minutes = (v: number) => fmt.minutes(v);
  const hoursTick = (v: number) => `${fmt.number(Math.round(v / 60))} ${tu('h')}`;
  const day = (l: string) => (YMD.test(l) ? fmt.date(l) : l);
  const title = (k: string) => t(`charts.${k}.title`);
  const desc = (k: string) => t(`charts.${k}.description`);

  // Enum labels go through `enums.*`; names and project keys stay as sent.
  const labelFor: Partial<Record<ChartEndpoint, (l: string) => string>> = {
    'projects-by-status': (l) => tEnums(`projectStatus.${l}`),
    'tasks-by-status': (l) => tEnums(`taskStatus.${l}`),
    'tasks-by-priority': (l) => tEnums(`priority.${l}`),
    'time-summary': day,
  };
  const isTime = (k: ChartEndpoint) => k === 'effort' || k === 'time-summary';
  // Status charts paint each bar in that status's own colour, the same one its badge uses on every page.
  const colorFor: Partial<Record<ChartEndpoint, (l: string, mode: 'light' | 'dark') => string | undefined>> = {
    'tasks-by-status': (l, mode) => TASK_STATUS_LOOK[l as TaskStatus]?.color[mode],
    'projects-by-status': (l, mode) => PROJECT_STATUS_LOOK[l as ProjectStatus]?.color[mode],
  };

  function renderChart(key: ChartEndpoint, data: ChartData) {
    const props = {
      data,
      title: title(key),
      description: desc(key),
      formatSeries: series,
      formatLabel: labelFor[key],
      formatValue: isTime(key) ? minutes : count,
      formatTick: isTime(key) ? hoursTick : undefined,
      categoryTitle: t(`charts.${key}.categoryAxis`),
      valueTitle: t(`charts.${key}.valueAxis`),
    };
    if (key === 'time-summary') return <LineChart {...props} />;
    return <BarChart {...props} horizontal={key === 'workload'} colorFor={colorFor[key]} />;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {charts.map((k) => (
        <ChartCard
          key={k}
          query={q[k]}
          title={title(k)}
          description={desc(k)}
          className={k === 'time-summary' ? 'lg:col-span-2' : undefined}
          formatSeries={series}
          formatLabel={labelFor[k]}
          formatValue={isTime(k) ? minutes : count}
        >
          {(data) => renderChart(k, data)}
        </ChartCard>
      ))}
    </div>
  );
}
