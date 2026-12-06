'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export type ErrorBoundaryProps = { error: unknown; retry: () => void };

/** Shared fallback for route-segment error boundaries (`error.tsx`). */
export function ErrorFallback({ error, retry, fullScreen = false }: ErrorBoundaryProps & { fullScreen?: boolean }) {
  const t = useTranslations('errors.errorPage');
  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : undefined;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center gap-4 px-4 text-center ${fullScreen ? 'min-h-screen' : 'min-h-[60vh]'}`}
    >
      <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
      <p className="max-w-md text-gray-600 dark:text-gray-400">{t('body')}</p>
      {digest && <p className="text-xs text-gray-500">{t('reference', { digest })}</p>}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
        >
          {t('retry')}
        </button>
        <Link
          href="/dashboard"
          className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-navy-700 hover:bg-gray-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5"
        >
          {t('home')}
        </Link>
      </div>
    </div>
  );
}
