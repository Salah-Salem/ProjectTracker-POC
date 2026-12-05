'use client';

import { useTranslations } from 'next-intl';
import { MdSync } from 'react-icons/md';
import { Button } from './Button';

/** 409 Conflict: keeps the user's input and offers "Load latest" (spec Edge Cases "Stale data"). */
export function ConflictBanner({ detail, onLoadLatest, loading }: { detail?: string; onLoadLatest: () => void; loading?: boolean }) {
  const t = useTranslations();
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <div className="flex-1">
        <p>{t('errors.conflict')}</p>
        {detail && (
          <p className="mt-1 text-xs opacity-80" lang="en" dir="ltr">
            <bdi>{detail}</bdi>
          </p>
        )}
      </div>
      <Button variant="secondary" size="sm" onClick={onLoadLatest} loading={loading}>
        <MdSync aria-hidden="true" className="h-4 w-4" />
        {t('common.loadLatest')}
      </Button>
    </div>
  );
}
