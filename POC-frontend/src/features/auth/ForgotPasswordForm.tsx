'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { Button, Field, FormError, Input } from 'components/ui';
import { useForgotPassword } from './hooks';
import { AuthNotice } from './AuthNotice';
import { forgotPasswordSchema, type ForgotPasswordValues } from './schemas';

/** FR-009: the same confirmation for any email; only rate limiting and outages are reported. */
export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const forgot = useForgotPassword();
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    forgot.mutate(values, {
      onSuccess: () => setDone(true),
      onError: (err) => {
        const kind = err instanceof ApiError ? err.kind : 'Unavailable';
        if (kind === 'RateLimited') setFormError('errors.rateLimited');
        else if (kind === 'Unavailable') setFormError('errors.unavailable');
        else setDone(true);
      },
    });
  });

  if (done) {
    return <AuthNotice title={t('forgot.doneTitle')} body={t('forgot.doneBody')} actions={[{ href: '/sign-in', label: t('common.backToSignIn') }]} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('forgot.title')}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('forgot.subtitle')}</p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError} />
        <Field label={t('signIn.email')} error={errors.email} errorValues={{ max: 256 }}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" autoComplete="email" dir="ltr" aria-describedby={describedBy} invalid={invalid} {...register('email')} />
          )}
        </Field>
        <Button type="submit" loading={forgot.isPending} className="w-full">
          {forgot.isPending ? t('forgot.submitting') : t('forgot.submit')}
        </Button>
      </form>
      <p className="text-center text-sm">
        <Link href="/sign-in" className="font-medium text-brand-500 hover:underline dark:text-brand-200">
          {t('common.backToSignIn')}
        </Link>
      </p>
    </div>
  );
}
