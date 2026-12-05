'use client';

import { useTranslations } from 'next-intl';

export function Logo({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('common');
  return (
    <>
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-sm font-bold text-white">
        PT
      </span>
      <span className={compact ? 'sr-only' : 'text-lg font-bold text-navy-700 dark:text-white'}>{t('appName')}</span>
    </>
  );
}
