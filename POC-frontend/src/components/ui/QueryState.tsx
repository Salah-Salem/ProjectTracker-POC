'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { UseQueryResult } from '@tanstack/react-query';
import { ApiError } from 'lib/api/client';
import { SkeletonBlock } from './Skeleton';
import { ErrorState, NotFoundState, PermissionMessage } from './States';

type Props<T> = {
  query: Pick<UseQueryResult<T>, 'data' | 'error' | 'isPending' | 'isError' | 'refetch'>;
  /** Returns true when the loaded data has nothing to show. */
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loading?: ReactNode;
  notFound?: { backHref: string; backLabel: ReactNode };
  children: (data: T) => ReactNode;
};

/** Renders exactly one of loading / empty / error / not-found / content (contracts/ui-routes.md). */
export function QueryState<T>({ query, isEmpty, empty, loading, notFound, children }: Props<T>) {
  const t = useTranslations('common');
  if (query.isPending) return <>{loading ?? <SkeletonBlock label={t('loading')} />}</>;
  if (query.isError) {
    const err = query.error;
    if (err instanceof ApiError && err.kind === 'NotFound' && notFound) return <NotFoundState {...notFound} />;
    if (err instanceof ApiError && err.kind === 'Forbidden') return <PermissionMessage />;
    if (err instanceof ApiError && err.kind === 'SessionEnded') return <SkeletonBlock label={t('loading')} />;
    const key = err instanceof ApiError && err.kind === 'NotFound' ? 'errors.notFound' : 'errors.loadFailed';
    return <ErrorState messageKey={key} onRetry={() => void query.refetch()} />;
  }
  const data = query.data as T;
  if (isEmpty?.(data)) return <>{empty}</>;
  return <>{children(data)}</>;
}
