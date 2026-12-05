'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { Spinner } from 'components/ui';
import { useConfirmEmail } from './hooks';
import { AuthNotice } from './AuthNotice';

type Params = { userId: string | null; email: string | null; token: string | null };

/** Confirms a pending email change from the emailed link, once (FR-009). */
export function ConfirmEmail({ userId, email, token }: Params) {
  const t = useTranslations('auth');
  const confirm = useConfirmEmail();
  const complete = !!userId && !!email && !!token;
  const sent = useRef(false);

  useEffect(() => {
    if (!complete || sent.current) return; // single-use token: never post twice (StrictMode)
    sent.current = true;
    confirm.mutate({ userId: userId!, email: email!, token: token! });
  }, [complete, confirm, userId, email, token]);

  const signIn = { href: '/sign-in', label: t('common.backToSignIn') };

  if (!complete) return <AuthNotice tone="error" title={t('invalidLink.title')} body={t('invalidLink.confirmEmail')} actions={[signIn]} />;
  if (confirm.isSuccess) return <AuthNotice title={t('confirmEmail.doneTitle')} body={t('confirmEmail.doneBody')} actions={[signIn]} />;
  if (confirm.isError) {
    const kind = confirm.error instanceof ApiError ? confirm.error.kind : 'Unavailable';
    if (kind === 'Unavailable' || kind === 'RateLimited') {
      return <AuthNotice tone="error" title={t('confirmEmail.failedTitle')} body={t(kind === 'RateLimited' ? 'confirmEmail.rateLimited' : 'confirmEmail.unavailable')} actions={[signIn]} />;
    }
    const body = kind === 'Conflict' ? t('confirmEmail.inUse') : t('invalidLink.confirmEmail');
    return <AuthNotice tone="error" title={t('invalidLink.title')} body={body} actions={[signIn]} />;
  }
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-6">
      <Spinner />
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('confirmEmail.working')}</p>
    </div>
  );
}
