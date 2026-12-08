'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { PRIORITIES, type ProjectDetail, type Task } from 'lib/api/types';
import { applyApiError, type FormMessage } from 'lib/forms';
import { splitMinutes } from 'lib/duration';
import { utcToday } from 'lib/dates';
import { assigneeOptions, canCreateTask, canEditTask, managesProject } from 'lib/permissions';
import { useCurrentUser } from 'features/auth/me';
import { useAssignableUsers } from 'features/users/hooks';
import { useProject, useProjectMembers, useProjectTeams } from 'features/projects/hooks';
import { Button, Card, ConflictBanner, Field, FormError, Input, PermissionMessage, QueryState, Select, SkeletonBlock, Textarea, useToast } from 'components/ui';
import { useCreateTask, useTask, useUpdateTask } from './hooks';
import { TASK_MAX, estimateOf, parseLabels, taskFormDefaults, taskSchemaFor, type TaskFormValues } from './schemas';

const FIELDS = ['title', 'description', 'teamId', 'priority', 'assigneeId', 'startDate', 'dueDate', 'estimateMinutes', 'labels', 'allowSelfAssignment'] as const;
const FIELD_HINTS = { estimatedMinutes: 'estimateMinutes' } as const;

type Props = { mode: 'create'; projectId: number } | { mode: 'edit'; taskId: number };

/** Create and edit (FR-016, FR-019); edit sends `version` and handles 409. */
export function TaskForm(props: Props) {
  if (props.mode === 'create') return <ForProject projectId={props.projectId} />;
  return <ForTask taskId={props.taskId} />;
}

function ForProject({ projectId }: { projectId: number }) {
  const t = useTranslations('projects');
  const project = useProject(projectId);
  return (
    <QueryState query={project} notFound={{ backHref: '/projects', backLabel: t('detail.backToList') }}>
      {(p) => <Gate project={p} />}
    </QueryState>
  );
}

function ForTask({ taskId }: { taskId: number }) {
  const t = useTranslations('tasks');
  const task = useTask(taskId);
  return (
    <QueryState query={task} notFound={{ backHref: '/my/tasks', backLabel: t('detail.backToMyTasks') }}>
      {(tk) => <ForTaskProject task={tk} />}
    </QueryState>
  );
}

function ForTaskProject({ task }: { task: Task }) {
  const tc = useTranslations('common');
  const project = useProject(task.projectId);
  if (!project.data) return project.isError ? <PermissionMessage /> : <SkeletonBlock label={tc('loading')} />;
  return <Gate project={project.data} task={task} />;
}

function Gate({ project, task }: { project: ProjectDetail; task?: Task }) {
  const tc = useTranslations('common');
  const me = useCurrentUser();
  const teams = useProjectTeams(project.id);
  const members = useProjectMembers(project.id);
  if (!me || !teams.data || !members.data) return <SkeletonBlock label={tc('loading')} />;
  const allowed = task ? canEditTask(me, project, teams.data, task) : canCreateTask(me, project, teams.data);
  if (!allowed) return <PermissionMessage />;
  return <TaskFormBody project={project} task={task} teams={teams.data} members={members.data} me={me} />;
}

function toValues(task: Task): TaskFormValues {
  const est = task.estimatedMinutes == null ? null : splitMinutes(task.estimatedMinutes);
  return {
    title: task.title,
    description: task.description ?? '',
    teamId: task.teamId ? String(task.teamId) : '',
    priority: task.priority,
    assigneeId: task.assignee?.id ?? '',
    startDate: task.startDate ?? '',
    dueDate: task.dueDate ?? '',
    estimateHours: est ? String(est.h) : '',
    estimateMinutes: est ? String(est.m) : '',
    labels: task.labels.join(', '),
    allowSelfAssignment: task.allowSelfAssignment,
  };
}

function TaskFormBody({
  project,
  task,
  teams,
  members,
  me,
}: {
  project: ProjectDetail;
  task?: Task;
  teams: NonNullable<ReturnType<typeof useProjectTeams>['data']>;
  members: NonNullable<ReturnType<typeof useProjectMembers>['data']>;
  me: NonNullable<ReturnType<typeof useCurrentUser>>;
}) {
  const t = useTranslations('tasks');
  const tc = useTranslations('common');
  const tEnums = useTranslations('enums');
  const router = useRouter();
  const toast = useToast();
  const create = useCreateTask(project.id);
  const update = useUpdateTask(task?.id ?? 0);
  const everyone = useAssignableUsers(!task && managesProject(me, project));
  const latest = useTask(task?.id ?? 0);
  const [version, setVersion] = useState(task?.version ?? 0);
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const [conflict, setConflict] = useState<ApiError | null>(null);
  // The saved dates (on edit) stay valid even if they have passed; any new or changed date must be today or later.
  const [initial] = useState<TaskFormValues>(() => (task ? toValues(task) : taskFormDefaults));
  const [schema] = useState(() => taskSchemaFor(initial));
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<TaskFormValues>({ resolver: zodResolver(schema), defaultValues: initial });

  const teamId = useWatch({ control, name: 'teamId' });
  const options = task
    ? []
    : assigneeOptions(me, project, teams, members, { teamId: teamId ? Number(teamId) : null, status: 'New', allowSelfAssignment: false, assignee: null }, everyone.data);
  const pending = create.isPending || update.isPending;
  // Date pickers offer today (UTC) or later, and a due date on or after the start date.
  const minDate = utcToday();
  const startDate = useWatch({ control, name: 'startDate' });
  const minDueDate = startDate && startDate > minDate ? startDate : minDate;

  const onError = (err: unknown) => {
    if (err instanceof ApiError && err.kind === 'Conflict' && task) {
      setConflict(err);
      return;
    }
    const mapped = err instanceof ApiError ? remap(err) : err;
    setFormError(applyApiError(mapped, setError, { fields: FIELDS }));
  };

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    setConflict(null);
    const common = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      teamId: v.teamId ? Number(v.teamId) : null,
      priority: v.priority,
      startDate: v.startDate || null,
      dueDate: v.dueDate || null,
      estimatedMinutes: estimateOf(v),
      labels: parseLabels(v.labels),
      allowSelfAssignment: v.allowSelfAssignment,
    };
    if (task) {
      update.mutate(
        { ...common, version },
        {
          onSuccess: () => {
            toast.success('tasks.form.saved');
            router.push(`/tasks/${task.id}`);
          },
          onError,
        },
      );
    } else {
      const { title, description, teamId: team, priority, startDate, dueDate, estimatedMinutes, labels, allowSelfAssignment } = common;
      create.mutate(
        { title, description, teamId: team, priority, assigneeId: v.assigneeId || null, startDate, dueDate, estimatedMinutes, labels, allowSelfAssignment },
        {
          onSuccess: (created) => {
            toast.success('tasks.form.created');
            router.push(`/tasks/${created.id}`);
          },
          onError,
        },
      );
    }
  });

  const loadLatest = async () => {
    const r = await latest.refetch();
    if (r.data) setVersion(r.data.version);
    setConflict(null);
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          <bdi>{project.name}</bdi>
          {task && (
            <>
              {' · '}
              <bdi dir="ltr">{task.key}</bdi>
            </>
          )}
        </p>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{task ? t('form.editTitle') : t('form.newTitle')}</h1>
      </div>
      <Card>
        <form noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3 sm:col-span-2">
            {conflict && <ConflictBanner detail={conflict.detail} loading={latest.isFetching} onLoadLatest={() => void loadLatest()} />}
            <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
          </div>
          <Field label={t('fields.title')} error={errors.title} errorValues={{ max: TASK_MAX.title }} className="sm:col-span-2">
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('title')} />}
          </Field>
          <Field label={t('fields.description')} optional error={errors.description} errorValues={{ max: TASK_MAX.description }} className="sm:col-span-2">
            {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} {...register('description')} />}
          </Field>
          <Field label={t('fields.team')} optional error={errors.teamId}>
            {({ id, describedBy, invalid }) => (
              <Select id={id} aria-describedby={describedBy} invalid={invalid} {...register('teamId')}>
                <option value="">{t('form.noTeam')}</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {!task && (
            <Field label={t('fields.assignee')} optional error={errors.assigneeId}>
              {({ id, describedBy, invalid }) => (
                <Select id={id} aria-describedby={describedBy} invalid={invalid} {...register('assigneeId')}>
                  <option value="">{tc('unassigned')}</option>
                  {options.map((m) => (
                    <option key={m.user.id} value={m.user.id}>
                      {m.user.displayName}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label={t('fields.priority')} error={errors.priority}>
            {({ id, describedBy, invalid }) => (
              <Select id={id} aria-describedby={describedBy} invalid={invalid} {...register('priority')}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {tEnums(`priority.${p}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('fields.startDate')} optional error={errors.startDate}>
            {({ id, describedBy, invalid }) => <Input id={id} type="date" min={minDate} aria-describedby={describedBy} invalid={invalid} {...register('startDate')} />}
          </Field>
          <Field label={t('fields.dueDate')} optional error={errors.dueDate}>
            {({ id, describedBy, invalid }) => <Input id={id} type="date" min={minDueDate} aria-describedby={describedBy} invalid={invalid} {...register('dueDate')} />}
          </Field>
          <fieldset className="flex flex-col gap-1.5" aria-describedby={errors.estimateMinutes ? 'estimate-error' : undefined}>
            <legend className="mb-1.5 text-sm font-medium text-navy-700 dark:text-white">
              {t('fields.estimate')} <span className="text-xs font-normal text-gray-500">({tc('optional')})</span>
            </legend>
            <div className="flex items-center gap-2">
              <Input type="number" inputMode="numeric" min={0} aria-label={t('form.estimateHours')} invalid={!!errors.estimateMinutes} className="w-24" {...register('estimateHours')} />
              <span className="text-sm text-gray-600">{tc('units.h')}</span>
              <Input type="number" inputMode="numeric" min={0} max={59} aria-label={t('form.estimateMinutes')} invalid={!!errors.estimateMinutes} className="w-24" {...register('estimateMinutes')} />
              <span className="text-sm text-gray-600">{tc('units.m')}</span>
            </div>
            {errors.estimateMinutes && <FieldMessage id="estimate-error" messageKey={errors.estimateMinutes.message} />}
          </fieldset>
          <Field label={t('fields.labels')} optional error={errors.labels} hint={t('form.labelsHint')} className="sm:col-span-2">
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('labels')} />}
          </Field>
          <label className="flex items-center gap-2 text-sm text-navy-700 sm:col-span-2 dark:text-white">
            <input type="checkbox" className="h-4 w-4 accent-brand-500" {...register('allowSelfAssignment')} />
            {t('fields.allowSelfAssignment')}
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => router.back()} disabled={pending}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={pending}>
              {task ? t('form.save') : t('form.create')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/** Maps the service's `estimatedMinutes` key onto the estimate inputs. */
function remap(err: ApiError): ApiError {
  const entries = Object.entries(err.fieldErrors).map(([k, v]) => [FIELD_HINTS[k as keyof typeof FIELD_HINTS] ?? k, v] as const);
  return new ApiError(err.kind, err.status, { fieldErrors: Object.fromEntries(entries), detail: err.detail });
}

function FieldMessage({ id, messageKey }: { id: string; messageKey?: string }) {
  const t = useTranslations();
  if (!messageKey) return null;
  const k = messageKey as Parameters<typeof t>[0];
  return (
    <p id={id} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
      {t.has(k) ? t(k) : messageKey}
    </p>
  );
}
