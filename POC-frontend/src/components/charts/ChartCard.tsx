'use client';

import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ChartData } from 'lib/api/types';
import { Card, EmptyState, QueryState } from 'components/ui';
import { DataTable } from './DataTable';
import type { ChartProps } from './types';

type Props = Omit<ChartProps, 'data'> & {
  query: UseQueryResult<ChartData>;
  children: (data: ChartData) => ReactNode;
  className?: string;
};

const isEmpty = (d: ChartData) => d.labels.length === 0 || d.series.every((s) => s.values.every((v) => !v));

/** A titled chart with loading/empty/error states and a chart ⇄ table switch (FR-031, FR-036). */
export function ChartCard({ query, title, description, children, className, ...format }: Props) {
  const t = useTranslations('dashboard.chart');
  const headingId = useId();
  const [table, setTable] = useState(false);
  return (
    <Card className={className}>
      <section aria-labelledby={headingId} className="flex h-full flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={headingId} className="text-base font-bold text-navy-700 dark:text-white">
              {title}
            </h2>
            {description && <p className="text-xs text-gray-600 dark:text-gray-400">{description}</p>}
          </div>
          {query.data && !isEmpty(query.data) && (
            <button
              type="button"
              aria-pressed={table}
              onClick={() => setTable((v) => !v)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-brand-500 hover:bg-gray-100 dark:text-brand-200 dark:hover:bg-navy-700"
            >
              {table ? t('showChart') : t('showTable')}
            </button>
          )}
        </div>
        <QueryState query={query} isEmpty={isEmpty} empty={<EmptyState title={t('empty')} body={t('emptyBody')} />}>
          {(data) => (table ? <DataTable data={data} title={title} {...format} /> : children(data))}
        </QueryState>
      </section>
    </Card>
  );
}
