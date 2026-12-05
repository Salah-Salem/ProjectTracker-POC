'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import type { TimeLog } from 'lib/api/types';
import { utcToday } from 'lib/dates';
import { parseDuration, splitMinutes } from 'lib/duration';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Dialog, Field, FormError, Input, Textarea, useToast } from 'components/ui';
import { useEditTimeLog, useLogTime } from './hooks';
import { TIME_MAX, timeLogSchema, type TimeLogValues } from './schemas';

const FIELDS = ['workDate', 'hours', 'minutes', 'description'] as const;
const FIELD_HINTS = { workDate: 'errors.field.workDate.future' };

type Props = {
  open: boolean;
  onClose: () => void;
  taskId: number;
  projectId?: number;
  /** When given, the dialog edits this entry. */
  entry?: TimeLog;
};

/** Log or correct time (FR-020, FR-022): date ≤ UTC today, 1 minute to 24 hours. */
export function LogTimeDialog({ open, onClose, ...rest }: Props) {
  // Mounting the form only while open gives fresh defaults (and a fresh UTC date) every time.
  if (!open) return null;
  return <LogTimeForm onClose={onClose} {...rest} />;
}

function LogTimeForm({ onClose, taskId, projectId, entry }: Omit<Props, 'open'>) {
  const t = useTranslations('time.dialog');
  const tc = useTranslations('common');
  const toast = useToast();
  const log = useLogTime(taskId, projectId);
  const edit = useEditTimeLog();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const today = utcToday();
  const split = entry ? splitMinutes(entry.durationMinutes) : null;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TimeLogValues>({
    resolver: zodResolver(timeLogSchema),
    defaultValues: {
      workDate: entry?.workDate ?? today,
      hours: split ? String(split.h) : '',
      minutes: split ? String(split.m) : '',
      description: entry?.description ?? '',
    },
  });
  const pending = log.isPending || edit.isPending;

  const onSubmit = handleSubmit((v) => {
    const d = parseDuration(v.hours, v.minutes);
    if (!d.ok) return;
    setFormError(null);
    const body = { workDate: v.workDate, durationMinutes: d.minutes, description: v.description.trim() || null };
    const handlers = {
      onSuccess: () => {
        toast.success(entry ? 'time.dialog.updated' : 'time.dialog.logged');
        onClose();
      },
      onError: (err: unknown) => {
        const mapped =
          err instanceof ApiError
            ? new ApiError(err.kind, err.status, {
                detail: err.detail,
                fieldErrors: Object.fromEntries(Object.entries(err.fieldErrors).map(([k, m]) => [k === 'durationMinutes' ? 'minutes' : k, m])),
              })
            : err;
        setFormError(applyApiError(mapped, setError, { fields: FIELDS, fieldHints: FIELD_HINTS }));
      },
    };
    if (entry) edit.mutate({ id: entry.id, taskId: entry.taskId, body }, handlers);
    else log.mutate(body, handlers);
  });

  return (
    <Dialog
      open
      onClose={onClose}
      busy={pending}
      title={entry ? t('editTitle') : t('title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {tc('cancel')}
          </Button>
          <Button type="submit" form="log-time-form" loading={pending}>
            {tc('save')}
          </Button>
        </>
      }
    >
      <form id="log-time-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <Field label={t('workDate')} error={errors.workDate}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="date" max={today} aria-describedby={describedBy} invalid={invalid} data-autofocus {...register('workDate')} />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hours')} error={errors.hours}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} type="number" inputMode="numeric" min={0} max={24} aria-describedby={describedBy} invalid={invalid} {...register('hours')} />
            )}
          </Field>
          <Field label={t('minutes')} error={errors.minutes}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} type="number" inputMode="numeric" min={0} max={59} aria-describedby={describedBy} invalid={invalid} {...register('minutes')} />
            )}
          </Field>
        </div>
        <Field label={t('description')} optional error={errors.description} errorValues={{ max: TIME_MAX.description }}>
          {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} className="min-h-16" {...register('description')} />}
        </Field>
      </form>
    </Dialog>
  );
}
