'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export type UrlUpdate = Record<string, string | readonly string[] | number | boolean | null | undefined>;

/**
 * Bookmarkable page state in searchParams (data-model.md §6). Changing any filter resets `page`
 * unless the update sets it. Empty values are removed, so defaults keep the address short.
 */
export function useUrlState() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const set = useCallback(
    (updates: UrlUpdate) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(updates)) {
        next.delete(key);
        if (Array.isArray(value)) value.filter(Boolean).forEach((v) => next.append(key, String(v)));
        else if (value !== null && value !== undefined && value !== '' && value !== false) next.set(key, String(value));
      }
      if (!('page' in updates)) next.delete('page');
      if (next.get('page') === '1') next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  return useMemo(
    () => ({
      params,
      get: (key: string) => params.get(key) ?? '',
      getAll: (key: string) => params.getAll(key),
      page: Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1),
      set,
    }),
    [params, set],
  );
}
