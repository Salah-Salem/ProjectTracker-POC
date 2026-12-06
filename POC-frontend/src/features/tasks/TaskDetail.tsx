'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MdChevronLeft } from 'react-icons/md';
import type { ProjectDetail, Task } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { allowedTaskTargets, assigneeOptions, canArchiveTask, canAssign, canChangeStatus, canEditTask, canSelfAssign, managesProject, type Me } from 'lib/permissions';
import { useAssignableUsers } from 'features/users/hooks';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { useProject, useProjectMembers, useProjectTeams } from 'features/projects/hooks';
import { Badge, Button, Card, ConfirmDialog, FormError, PriorityBadge, QueryState, StatusBadge, useToast } from 'components/ui';
import { TakeTaskButton } from 'features/my-work/TakeTaskButton';
import { useArchiveTask, useTask } from './hooks';
import { TaskStatusControl } from './TaskStatusControl';
import { AssigneeControl } from './AssigneeControl';
import { HistoryList } from './HistoryList';
import { Comments } from './Comments';

/** `/tasks/[taskId]` (US3–US5). `timeSection` is filled by US5 (T093). */
export function TaskDetail({ taskId, timeSection }: { taskId: number; timeSection?: (ctx: { task: Task; project: ProjectDetail; me: Me }) => ReactNode }) {
  const t = useTranslations('tasks');
  const query = useTask(taskId);
  return (
    <QueryState query={query} notFound={{ backHref: '/my/tasks', backLabel: t('detail.backToMyTasks') }}>
      {(task) => <Loaded task={task} timeSection={timeSection} />}
    </QueryState>
  );
}

function Loaded({ task, timeSection }: { task: Task; timeSection?: Parameters<typeof TaskDetail>[0]['timeSection'] }) {
  const t = useTranslations('tasks');
  const tc = useTranslations('common');
  const fmt = useFormat();
  const me = useCurrentUser();
  const project = useProject(task.projectId);
  const teams = useProjectTeams(task.projectId);
  const members = useProjectMembers(task.projectId);
  const p = project.data;
  const everyone = useAssignableUsers(!!me && !!p && managesProject(me, p) && !p.isArchived);
  const ready = !!me && !!p && !!teams.data;
  const team = teams.data?.find((x) => x.id === task.teamId);

  return (
    <div className="flex flex-col gap-5">
      <Link href={`/projects/${task.projectId}?tab=tasks`} className="inline-flex w-fit items-center gap-1 text-sm text-gray-600 hover:text-brand-500 dark:text-gray-400">
        <MdChevronLeft aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
        {p ? <bdi>{p.name}</bdi> : t('detail.backToProject')}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">
              <span dir="ltr">{task.key}</span>
            </Badge>
            <StatusBadge kind="task" status={task.status} />
            <PriorityBadge priority={task.priority} />
            {task.isOverdue && <Badge tone="red">{t('overdue')}</Badge>}
          </div>
          <h1 className="text-2xl font-bold text-navy-700 dark:text-white">
            <bdi>{task.title}</bdi>
          </h1>
        </div>
        {ready && !p.isArchived && (
          <div className="flex flex-wrap gap-2">
            {canSelfAssign(task) && <TakeTaskButton task={task} size="md" />}
            {canChangeStatus(me, p, teams.data, task) && <TaskStatusControl task={task} targets={allowedTaskTargets(me, p, teams.data, task)} />}
            {canAssign(me, p, teams.data, task) && members.data && (
              <AssigneeControl task={task} options={assigneeOptions(me, p, teams.data, members.data, task, everyone.data)} />
            )}
            {canEditTask(me, p, teams.data, task) && (
              <Link href={`/tasks/${task.id}/edit`} className="inline-flex items-center rounded-xl border border-gray-200 bg-lightPrimary px-4 py-2.5 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-navy-600 dark:bg-navy-700 dark:text-white">
                {tc('edit')}
              </Link>
            )}
            {canArchiveTask(me, p, teams.data, task) && <ArchiveTaskButton task={task} />}
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5 lg:col-span-2">
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('fields.description')}</h2>
            {task.description ? (
              <p className="whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-200">
                <bdi>{task.description}</bdi>
              </p>
            ) : (
              <p className="text-sm text-gray-500">{t('detail.noDescription')}</p>
            )}
          </Card>
          {ready && timeSection?.({ task, project: p, me })}
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('comments.title')}</h2>
            <Comments taskId={task.id} me={me} project={p} readOnly={!!p?.isArchived} />
          </Card>
        </div>
        <div className="flex flex-col gap-5">
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('detail.details')}</h2>
            <dl className="grid gap-3">
              <Item label={t('fields.assignee')}>{task.assignee ? <bdi>{task.assignee.displayName}</bdi> : tc('unassigned')}</Item>
              <Item label={t('fields.reporter')}>
                <bdi>{task.reporter.displayName}</bdi>
              </Item>
              <Item label={t('fields.team')}>{team ? <bdi>{team.name}</bdi> : t('form.noTeam')}</Item>
              <Item label={t('fields.startDate')}>{fmt.date(task.startDate) || '—'}</Item>
              <Item label={t('fields.dueDate')}>{fmt.date(task.dueDate) || '—'}</Item>
              <Item label={t('fields.estimate')}>{task.estimatedMinutes == null ? '—' : fmt.minutes(task.estimatedMinutes)}</Item>
              <Item label={t('fields.logged')}>{fmt.minutes(task.loggedMinutes)}</Item>
              {task.labels.length > 0 && (
                <Item label={t('fields.labels')}>
                  <span className="flex flex-wrap gap-1">
                    {task.labels.map((l) => (
                      <Badge key={l}>
                        <bdi>{l}</bdi>
                      </Badge>
                    ))}
                  </span>
                </Item>
              )}
              <Item label={t('fields.allowSelfAssignment')}>{task.allowSelfAssignment ? t('detail.yes') : t('detail.no')}</Item>
              <Item label={t('detail.updated')}>{fmt.instant(task.updatedAt)}</Item>
            </dl>
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold text-navy-700 dark:text-white">{t('history.title')}</h2>
            <HistoryList taskId={task.id} />
          </Card>
        </div>
      </div>
    </div>
  );
}

function ArchiveTaskButton({ task }: { task: Task }) {
  const t = useTranslations('tasks.archive');
  const archive = useArchiveTask(task.id, task.projectId);
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {t('button')}
      </Button>
      <ConfirmDialog
        open={open}
        danger
        busy={archive.isPending}
        title={t('confirmTitle')}
        body={t('confirmBody', { key: task.key })}
        confirmLabel={t('confirm')}
        onCancel={() => {
          archive.reset();
          setOpen(false);
        }}
        onConfirm={() =>
          archive.mutate(undefined, {
            onSuccess: () => {
              toast.success('tasks.archive.done');
              router.push(`/projects/${task.projectId}?tab=tasks`);
            },
          })
        }
      >
        {archive.isError && (
          <div className="mt-3">
            <FormError messageKey={errorMessageKey(archive.error)} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

function Item({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-xs font-medium text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-end text-sm text-navy-700 dark:text-white">{children}</dd>
    </div>
  );
}
