'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate, formatInstant, formatLocale } from './dates';
import { formatMinutes } from './duration';

/** Locale-aware display helpers (data-model.md §8, §10). */
export function useFormat() {
  const locale = useLocale();
  const t = useTranslations('common.units');
  return useMemo(() => {
    const units = { h: t('h'), m: t('m') };
    const number = new Intl.NumberFormat(formatLocale(locale));
    return {
      locale,
      minutes: (n: number | null | undefined) => (n == null ? '' : formatMinutes(n, units)),
      date: (ymd: string | null | undefined) => formatDate(ymd, locale),
      instant: (iso: string | null | undefined) => formatInstant(iso, locale),
      number: (n: number) => number.format(n),
    };
  }, [locale, t]);
}
