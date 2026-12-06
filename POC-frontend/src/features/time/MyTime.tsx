'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { addDays, utcToday } from 'lib/dates';
import { canEditTimeLog } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { Card, DataTable, DateFilter, EmptyState, QueryState } from 'components/ui';
import { TIME_PAGE_SIZE, useMyTimeLogs } from './hooks';
import { TimeEntryActions } from './TimeEntryActions';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const RANGE_DAYS = 30;

/** `/my/time` — my entries for a range (default: the last 30 days), with the range total. */
export function MyTime() {
  const t = useTranslations('time.mine');
  const fmt = useFormat();
  const url = useUrlState();
  const me = useCurrentUser();
  const today = utcToday();
  const to = YMD.test(url.get('to')) ? url.get('to') : today;
  const from = YMD.test(url.get('from')) ? url.get('from') : addDays(to, -RANGE_DAYS);
  const query = useMyTimeLogs({ from, to, page: url.page });
  const now = new Date();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
      <Card className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('from')}
          <DateFilter value={from} max={to} onCommit={(v) => url.set({ from: v })} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('to')}
          <DateFilter value={to} min={from} max={today} onCommit={(v) => url.set({ to: v })} />
        </label>
        <div className="ms-auto text-end">
          <p className="text-xs text-gray-600 dark:text-gray-400">{t('total')}</p>
          <p data-testid="range-total" className="text-2xl font-bold text-navy-700 dark:text-white">
            {query.data ? fmt.minutes(query.data.totalMinutes ?? 0) : '—'}
          </p>
        </div>
      </Card>
      <Card className="p-0 sm:p-0">
        <QueryState query={query} isEmpty={(d) => (d.items ?? []).length === 0} empty={<EmptyState title={t('emptyTitle')} body={t('emptyBody')} />}>
          {(data) => (
            <DataTable
              rows={data.items ?? []}
              dataKey="id"
              label={t('title')}
              pagination={{ page: url.page, pageSize: TIME_PAGE_SIZE, total: data.totalCount, onChange: (page) => url.set({ page }) }}
              columns={[
                { id: 'date', header: t('date'), className: 'w-36 whitespace-nowrap text-gray-700 dark:text-gray-300', cell: (log) => fmt.date(log.workDate) },
                {
                  id: 'task',
                  header: t('task'),
                  className: 'w-32',
                  cell: (log) => (
                    <Link href={`/tasks/${log.taskId}`} className="font-mono text-sm font-semibold text-brand-500 hover:underline dark:text-brand-200">
                      <bdi dir="ltr">{log.taskKey}</bdi>
                    </Link>
                  ),
                },
                {
                  id: 'duration',
                  header: t('duration'),
                  className: 'w-28 whitespace-nowrap font-semibold text-navy-700 dark:text-white',
                  cell: (log) => fmt.minutes(log.durationMinutes),
                },
                {
                  id: 'note',
                  header: t('note'),
                  className: 'min-w-48 text-gray-600 dark:text-gray-400',
                  cell: (log) => (log.description ? <bdi>{log.description}</bdi> : '—'),
                },
                {
                  id: 'actions',
                  header: t('actions'),
                  srOnlyHeader: true,
                  align: 'end',
                  cell: (log) => me && canEditTimeLog(me, log, now) && <TimeEntryActions entry={log} />,
                },
              ]}
            />
          )}
        </QueryState>
      </Card>
    </div>
  );
}
