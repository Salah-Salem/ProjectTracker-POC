'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { errorMessageKey } from 'lib/forms';
import type { Task } from 'lib/api/types';
import { Button, useToast } from 'components/ui';
import { useSelfAssign } from './hooks';

/** "Take task" (FR-018). A 409 means someone else was faster; the lists refetch either way. */
export function TakeTaskButton({ task, size = 'sm' }: { task: Pick<Task, 'id' | 'key'>; size?: 'sm' | 'md' }) {
  const t = useTranslations('myWork.available');
  const take = useSelfAssign();
  const toast = useToast();
  return (
    <Button
      size={size}
      loading={take.isPending}
      onClick={() =>
        take.mutate(task.id, {
          onSuccess: () => toast.success('myWork.available.taken', { key: task.key }),
          onError: (e) =>
            e instanceof ApiError && e.kind === 'Conflict'
              ? toast.error('myWork.available.noLongerAvailable')
              : toast.error(errorMessageKey(e) ?? 'errors.unavailable'),
        })
      }
    >
      {t('take')}
    </Button>
  );
}
