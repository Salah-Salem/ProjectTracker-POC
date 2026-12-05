'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TimeLog } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { Button, ConfirmDialog, useToast } from 'components/ui';
import { useDeleteTimeLog } from './hooks';
import { LogTimeDialog } from './LogTimeDialog';

/** Edit and delete for one entry; the caller decides visibility with `canEditTimeLog`. */
export function TimeEntryActions({ entry }: { entry: TimeLog }) {
  const t = useTranslations('time');
  const tc = useTranslations('common');
  const toast = useToast();
  const remove = useDeleteTimeLog();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <span className="flex gap-1">
      <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
        {tc('edit')}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
        {tc('delete')}
      </Button>
      <LogTimeDialog open={editing} onClose={() => setEditing(false)} taskId={entry.taskId} entry={entry} />
      <ConfirmDialog
        open={deleting}
        danger
        busy={remove.isPending}
        title={t('delete.title')}
        body={t('delete.body')}
        confirmLabel={t('delete.confirm')}
        onCancel={() => setDeleting(false)}
        onConfirm={() =>
          remove.mutate(
            { id: entry.id, taskId: entry.taskId },
            {
              onSuccess: () => {
                setDeleting(false);
                toast.success('time.delete.done');
              },
              onError: (e) => {
                setDeleting(false);
                toast.error(errorMessageKey(e) ?? 'errors.unavailable');
              },
            },
          )
        }
      />
    </span>
  );
}
