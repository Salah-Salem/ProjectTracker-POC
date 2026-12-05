'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { addDays, utcToday } from 'lib/dates';
import { canEditTimeLog } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { Card, DateFilter, EmptyState, Pagination, QueryState } from 'components/ui';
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
            <>
              <div role="table" aria-label={t('title')}>
                <div role="rowgroup" className="hidden border-b border-gray-100 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 md:grid md:grid-cols-[9rem_8rem_7rem_1fr_9rem] md:gap-4 dark:border-navy-700">
                  <div role="row" className="contents">
                    <span role="columnheader">{t('date')}</span>
                    <span role="columnheader">{t('task')}</span>
                    <span role="columnheader">{t('duration')}</span>
                    <span role="columnheader">{t('note')}</span>
                    <span role="columnheader" className="sr-only">
                      {t('actions')}
                    </span>
                  </div>
                </div>
                <div role="rowgroup">
                  {(data.items ?? []).map((log) => (
                    <div
                      key={log.id}
                      role="row"
                      className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 border-b border-gray-100 px-5 py-3 last:border-b-0 md:grid-cols-[9rem_8rem_7rem_1fr_9rem] md:gap-4 dark:border-navy-700"
                    >
                      <span role="cell" className="text-sm text-gray-700 dark:text-gray-300">
                        {fmt.date(log.workDate)}
                      </span>
                      <span role="cell">
                        <Link href={`/tasks/${log.taskId}`} className="font-mono text-sm font-semibold text-brand-500 hover:underline dark:text-brand-200">
                          <bdi dir="ltr">{log.taskKey}</bdi>
                        </Link>
                      </span>
                      <span role="cell" className="text-sm font-semibold text-navy-700 dark:text-white">
                        {fmt.minutes(log.durationMinutes)}
                      </span>
                      <span role="cell" className="min-w-0 truncate text-sm text-gray-600 dark:text-gray-400">
                        {log.description ? <bdi>{log.description}</bdi> : '—'}
                      </span>
                      <span role="cell" className="col-span-2 md:col-span-1 md:justify-self-end">
                        {me && canEditTimeLog(me, log, now) && <TimeEntryActions entry={log} />}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="px-5 pb-4">
                <Pagination page={url.page} pageSize={TIME_PAGE_SIZE} total={data.totalCount} onChange={(page) => url.set({ page })} />
              </div>
            </>
          )}
        </QueryState>
      </Card>
    </div>
  );
}
