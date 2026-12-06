'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import type { Task, TaskStatus } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import type { Target } from 'lib/permissions';
import { Button, ConflictBanner, Dialog, Field, FormError, Select, Textarea, useToast } from 'components/ui';
import { useChangeTaskStatus, useTask } from './hooks';
import { TASK_MAX, statusNoteSchema } from './schemas';

/** FR-014: allowed targets only; an out-of-table Closed is an override and is confirmed. */
export function TaskStatusControl({ task, targets }: { task: Task; targets: Target<TaskStatus>[] }) {
  const t = useTranslations('tasks.status');
  const tc = useTranslations('common');
  const tEnums = useTranslations('enums');
  const toast = useToast();
  const change = useChangeTaskStatus(task.id);
  const latest = useTask(task.id);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<TaskStatus>(task.status);
  const [note, setNote] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  if (targets.length === 0) return null;

  // The current status is pre-selected (like the assignee picker); Save stays disabled until it changes.
  const chosen = target === task.status ? undefined : targets.find((x) => x.status === target);
  const noteError = statusNoteSchema.safeParse(note).success ? null : 'validation.maxLength';
  const close = () => {
    setOpen(false);
    setTarget(task.status);
    setNote('');
    setError(null);
  };
  const save = () => {
    if (!chosen || noteError) return;
    setError(null);
    change.mutate(
      { status: chosen.status, ...(note.trim() ? { note: note.trim() } : {}), ...(chosen.override ? { override: true } : {}), version: task.version },
      {
        onSuccess: () => {
          toast.success('tasks.status.changed');
          close();
        },
        onError: (e) => setError(e instanceof ApiError ? e : new ApiError('Unavailable', 0)),
      },
    );
  };

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setTarget(task.status);
          setOpen(true);
        }}
      >
        {t('change')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        busy={change.isPending}
        title={t('title')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={change.isPending}>
              {tc('cancel')}
            </Button>
            <Button variant={chosen?.override ? 'danger' : 'primary'} onClick={save} loading={change.isPending} disabled={!chosen}>
              {chosen?.override ? t('confirmOverride') : tc('save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {error?.kind === 'Conflict' ? (
            <ConflictBanner detail={error.detail} loading={latest.isFetching} onLoadLatest={() => void latest.refetch().then(() => setError(null))} />
          ) : error ? (
            <FormError messageKey={errorMessageKey(error)} detail={error.detail} />
          ) : null}
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t('current')}: <strong>{tEnums(`taskStatus.${task.status}`)}</strong>
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
            {t('target')}
            <Select value={target} onChange={(e) => setTarget(e.target.value as TaskStatus)} data-autofocus>
              <option value={task.status}>{t('currentOption', { status: tEnums(`taskStatus.${task.status}`) })}</option>
              {targets
                .filter((x) => x.status !== task.status)
                .map((x) => (
                  <option key={`${x.status}-${x.override}`} value={x.status}>
                    {x.override ? t('overrideOption', { status: tEnums(`taskStatus.${x.status}`) }) : tEnums(`taskStatus.${x.status}`)}
                  </option>
                ))}
            </Select>
          </label>
          {chosen?.override && (
            <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
              {t('overrideWarning')}
            </p>
          )}
          <Field label={t('note')} optional error={noteError} errorValues={{ max: TASK_MAX.note }}>
            {({ id, describedBy, invalid }) => (
              <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={describedBy} invalid={invalid} className="min-h-16" />
            )}
          </Field>
        </div>
      </Dialog>
    </>
  );
}
