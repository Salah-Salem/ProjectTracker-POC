'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdErrorOutline, MdInbox, MdLock, MdSearchOff } from 'react-icons/md';
import { Button } from './Button';
import { useMessage } from './useMessage';

function Panel({ icon, title, children, role }: { icon: ReactNode; title: ReactNode; children?: ReactNode; role?: string }) {
  return (
    <div role={role} className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <span className="text-4xl text-gray-400 dark:text-gray-500" aria-hidden="true">
        {icon}
      </span>
      <p className="text-base font-semibold text-navy-700 dark:text-white">{title}</p>
      {children}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return (
    <Panel icon={<MdInbox />} title={title}>
      {body && <p className="max-w-md text-sm text-gray-600 dark:text-gray-400">{body}</p>}
      {action}
    </Panel>
  );
}

export function ErrorState({ messageKey = 'errors.loadFailed', onRetry }: { messageKey?: string; onRetry?: () => void }) {
  const t = useTranslations('common');
  const tr = useMessage();
  return (
    <Panel icon={<MdErrorOutline />} title={tr(messageKey)} role="alert">
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t('retry')}
        </Button>
      )}
    </Panel>
  );
}

export function NotFoundState({ backHref, backLabel }: { backHref: string; backLabel: ReactNode }) {
  const t = useTranslations('errors');
  return (
    <Panel icon={<MdSearchOff />} title={t('notFoundPage.title')} role="alert">
      <p className="max-w-md text-sm text-gray-600 dark:text-gray-400">{t('notFound')}</p>
      <Link href={backHref} className="text-sm font-medium text-brand-500 underline-offset-2 hover:underline dark:text-brand-200">
        {backLabel}
      </Link>
    </Panel>
  );
}

/** Inline message when the service refuses an action (FR-028). */
export function PermissionMessage({ messageKey = 'errors.forbidden' }: { messageKey?: string }) {
  const tr = useMessage();
  return (
    <div role="alert" className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <MdLock aria-hidden="true" className="shrink-0" />
      <span>{tr(messageKey)}</span>
    </div>
  );
}
