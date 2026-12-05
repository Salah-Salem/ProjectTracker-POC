'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail, ProjectStatus } from 'lib/api/types';
import { ApiError } from 'lib/api/client';
import { errorMessageKey } from 'lib/forms';
import { allowedProjectTargets, type Me } from 'lib/permissions';
import { Button, ConflictBanner, Dialog, FormError, Select, useMessage, useToast } from 'components/ui';
import { useChangeProjectStatus, useProject } from './hooks';

/** FR-012: only the allowed targets; the Admin override only for →Closed; 409 keeps the choice. */
export function ProjectStatusControl({ me, project }: { me: Me; project: ProjectDetail }) {
  const t = useTranslations('projects.status');
  const tc = useTranslations('common');
  const tEnums = useTranslations('enums');
  const tr = useMessage();
  const toast = useToast();
  const change = useChangeProjectStatus(project.id);
  const latest = useProject(project.id);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<ProjectStatus | ''>('');
  const [override, setOverride] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const targets = allowedProjectTargets(me, project);
  if (targets.length === 0) return null;
  const statuses = [...new Set(targets.map((x) => x.status))];
  const canOverride = targets.some((x) => x.status === target && x.override);

  const close = () => {
    setOpen(false);
    setTarget('');
    setOverride(false);
    setError(null);
  };
  const save = () => {
    if (!target) return;
    setError(null);
    change.mutate(
      { status: target, version: project.version, ...(canOverride && override ? { override: true } : {}) },
      {
        onSuccess: () => {
          toast.success('projects.status.changed');
          close();
        },
        onError: (err) => setError(err instanceof ApiError ? err : new ApiError('Unavailable', 0)),
      },
    );
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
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
            <Button onClick={save} loading={change.isPending} disabled={!target}>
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
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t('current')}: <strong>{tEnums(`projectStatus.${project.status}`)}</strong>
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
            {t('target')}
            <Select value={target} onChange={(e) => setTarget(e.target.value as ProjectStatus)} data-autofocus>
              <option value="">{t('choose')}</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {tEnums(`projectStatus.${s}`)}
                </option>
              ))}
            </Select>
          </label>
          {canOverride && (
            <label className="flex items-start gap-2 text-sm text-navy-700 dark:text-white">
              <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-500" />
              <span>{t('override')}</span>
            </label>
          )}
          {target === 'Closed' && !override && <p className="text-xs text-gray-600 dark:text-gray-400">{tr('projects.status.closeHint')}</p>}
        </div>
      </Dialog>
    </>
  );
}

