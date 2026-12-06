'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import type { Task } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import type { PersonOption } from 'lib/permissions';
import { Button, ConflictBanner, Dialog, FormError, Select, useToast } from 'components/ui';
import { useChangeAssignee, useTask } from './hooks';

/** FR-015: eligible people only (Admin/PM: any active non-Admin user; a TL: their team); "Unassigned" removes the assignee. */
export function AssigneeControl({ task, options }: { task: Task; options: PersonOption[] }) {
  const t = useTranslations('tasks.assignee');
  const tc = useTranslations('common');
  const toast = useToast();
  const change = useChangeAssignee(task.id);
  const latest = useTask(task.id);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(task.assignee?.id ?? '');
  const [error, setError] = useState<ApiError | null>(null);

  const show = () => {
    setValue(task.assignee?.id ?? '');
    setError(null);
    setOpen(true);
  };
  const save = () => {
    setError(null);
    change.mutate(
      { assigneeId: value || null, version: task.version },
      {
        onSuccess: () => {
          toast.success('tasks.assignee.changed');
          setOpen(false);
        },
        onError: (e) => setError(e instanceof ApiError ? e : new ApiError('Unavailable', 0)),
      },
    );
  };

  return (
    <>
      <Button variant="secondary" onClick={show}>
        {t('change')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        busy={change.isPending}
        title={t('title')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={change.isPending}>
              {tc('cancel')}
            </Button>
            <Button onClick={save} loading={change.isPending}>
              {tc('save')}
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
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
            {t('label')}
            <Select value={value} onChange={(e) => setValue(e.target.value)} data-autofocus>
              <option value="">{tc('unassigned')}</option>
              {options.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.displayName}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </Dialog>
    </>
  );
}
