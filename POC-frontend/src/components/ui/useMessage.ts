'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

export type MessageValues = Record<string, string | number | Date>;

/** Translates a full message key (e.g. "errors.conflict"); unknown keys are shown as given. */
export function useMessage() {
  const t = useTranslations();
  return useCallback(
    (key: string | undefined | null, values?: MessageValues): string => {
      if (!key) return '';
      // Keys come from data (stores, Problem Details mapping), so they are checked at runtime.
      const k = key as Parameters<typeof t>[0];
      return t.has(k) ? t(k, values) : key;
    },
    [t],
  );
}
