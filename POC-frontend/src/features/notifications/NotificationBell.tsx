'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { MdNotifications, MdNotificationsNone } from 'react-icons/md';
import { cx } from 'lib/cx';
import { useFormat } from 'lib/use-format';
import type { Notification } from 'lib/api/types';
import { Skeleton } from 'components/ui';
import { useInbox, useMarkAllRead, useMarkRead, useUnreadCount } from './hooks';
import { useNotificationStream } from './realtime';
import { useNotificationText, type NotificationText } from './text';

/** Top-bar bell: live unread badge and a panel with the newest notifications. */
export function NotificationBell() {
  useNotificationStream();
  const t = useTranslations('notifications');
  const router = useRouter();
  const fmt = useFormat();
  const describe = useNotificationText();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const unread = useUnreadCount();
  const inbox = useInbox(open);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const count = unread.data?.count ?? 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const openItem = (n: Notification) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    router.push(n.actionRoute);
  };

  const Icon = count > 0 ? MdNotifications : MdNotificationsNone;
  const items = inbox.data?.items ?? [];
  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={count > 0 ? t('bellUnread', { count }) : t('bell')}
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-xl p-2 text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
      >
        <Icon aria-hidden="true" className="h-6 w-6" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute end-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white"
          >
            {count > 99 ? '99+' : fmt.number(count)}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('title')}
          className="absolute end-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-100 bg-white shadow-lg dark:border-navy-700 dark:bg-navy-800"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2 dark:border-navy-700">
            <h2 className="text-sm font-semibold text-navy-700 dark:text-white">{t('title')}</h2>
            <button
              type="button"
              disabled={count === 0 || markAll.isPending}
              onClick={() => markAll.mutate()}
              className="rounded px-1 text-xs font-medium text-brand-500 hover:underline disabled:cursor-not-allowed disabled:text-gray-400 disabled:no-underline"
            >
              {t('markAllRead')}
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {inbox.isPending ? (
              <div className="space-y-2 p-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : inbox.isError ? (
              <p className="p-4 text-sm text-red-600">{t('loadFailed')}</p>
            ) : items.length === 0 ? (
              <p className="p-4 text-sm text-gray-600 dark:text-gray-400">{t('empty')}</p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      className={cx(
                        'flex w-full gap-2 px-3 py-2 text-start hover:bg-gray-100 dark:hover:bg-navy-700',
                        !n.readAt && 'bg-brand-50/60 dark:bg-navy-700/50',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand-500')}
                      />
                      <span className="min-w-0 flex-1">
                        <NotificationLines text={describe(n)} />
                        <span className="mt-0.5 block text-[11px] text-gray-500">
                          {fmt.instant(n.createdAt)}
                          {!n.readAt && <span className="sr-only"> — {t('unread')}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Title and message; the stored English copy (older notifications) is marked as English, left-to-right. */
function NotificationLines({ text }: { text: NotificationText }) {
  const english = text.translated ? {} : ({ lang: 'en', dir: 'ltr' } as const);
  return (
    <>
      <span className="block truncate text-sm font-medium text-navy-700 dark:text-white" {...english}>
        {text.title}
      </span>
      <span className="line-clamp-2 block text-xs text-gray-600 dark:text-gray-400" {...english}>
        {text.message}
      </span>
    </>
  );
}
