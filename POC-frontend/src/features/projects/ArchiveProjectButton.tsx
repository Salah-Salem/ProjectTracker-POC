'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { canArchiveProject, type Me } from 'lib/permissions';
import { Button, ConfirmDialog, FormError } from 'components/ui';
import { useToast } from 'components/ui/Toast';
import { useArchiveProject } from './hooks';

/** Admin only; archiving is final, so it is confirmed first (FR-012). */
export function ArchiveProjectButton({ me, project }: { me: Me; project: ProjectDetail }) {
  const t = useTranslations('projects.archive');
  const archive = useArchiveProject(project.id);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  if (!canArchiveProject(me, project)) return null;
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
        body={t('confirmBody', { name: project.name })}
        confirmLabel={t('confirm')}
        onCancel={() => {
          archive.reset();
          setOpen(false);
        }}
        onConfirm={() =>
          archive.mutate(undefined, {
            onSuccess: () => {
              toast.success('projects.archive.done');
              setOpen(false);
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
