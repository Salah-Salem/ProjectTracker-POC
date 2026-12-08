'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { safeNext } from 'lib/safe-next';
import { Button, Field, FormError, Input, PasswordInput } from 'components/ui';
import { useSignIn } from './hooks';
import { signInSchema, type SignInValues } from './schemas';
import type { SignInReason } from './sign-in-reasons';


/** FR-007, FR-008: one generic message for any failed sign-in; 429 has its own message. */
export function SignInForm({ next, reason }: { next?: string | null; reason?: SignInReason | null }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const signIn = useSignIn();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    signIn.mutate(values, {
      onSuccess: () => {
        router.replace(safeNext(next));
        router.refresh();
      },
      onError: (err) => {
        const kind = err instanceof ApiError ? err.kind : 'Unavailable';
        if (kind === 'RateLimited') setFormError('errors.rateLimited');
        else if (kind === 'Unavailable') setFormError('errors.unavailable');
        else setFormError('auth.signIn.genericError');
      },
    });
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('signIn.title')}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('signIn.subtitle')}</p>
      </div>
      {reason && (
        <p role="status" className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:border-navy-600 dark:bg-navy-700 dark:text-white">
          {t(`reason.${reason}`)}
        </p>
      )}
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError} />
        <Field label={t('signIn.email')} error={errors.email}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" autoComplete="username" dir="ltr" aria-describedby={describedBy} invalid={invalid} {...register('email')} />
          )}
        </Field>
        <Field label={t('signIn.password')} error={errors.password}>
          {({ id, describedBy, invalid }) => (
            <PasswordInput id={id} autoComplete="current-password" aria-describedby={describedBy} invalid={invalid} {...register('password')} />
          )}
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-brand-500 hover:underline dark:text-brand-200">
            {t('signIn.forgot')}
          </Link>
        </div>
        <Button type="submit" loading={signIn.isPending} className="w-full">
          {signIn.isPending ? t('signIn.submitting') : t('signIn.submit')}
        </Button>
      </form>
      <p className="text-center text-sm text-gray-600 dark:text-gray-400">
        {t('signIn.noAccount')}{' '}
        <Link href="/register" className="font-medium text-brand-500 hover:underline dark:text-brand-200">
          {t('signIn.createAccount')}
        </Link>
      </p>
    </div>
  );
}
