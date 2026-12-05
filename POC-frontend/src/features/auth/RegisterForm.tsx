'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Field, FormError, Input } from 'components/ui';
import { useRegister } from './hooks';
import { AuthNotice } from './AuthNotice';
import { REGISTER_MAX, registerSchema, type RegisterValues } from './schemas';

const FIELDS = ['firstName', 'lastName', 'email'] as const;

/** FR-009: the same confirmation whatever the outcome; field errors only for a 400. */
export function RegisterForm() {
  const t = useTranslations('auth');
  const registerUser = useRegister();
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema), defaultValues: { firstName: '', lastName: '', email: '' } });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    registerUser.mutate(values, {
      onSuccess: () => setDone(true),
      onError: (err) => {
        // A duplicate must look exactly like a new address (no account enumeration).
        if (err instanceof ApiError && err.kind === 'Conflict') return setDone(true);
        setFormError(applyApiError(err, setError, { fields: FIELDS }));
      },
    });
  });

  if (done) {
    return <AuthNotice title={t('register.doneTitle')} body={t('register.doneBody')} actions={[{ href: '/sign-in', label: t('common.backToSignIn') }]} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('register.title')}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('register.subtitle')}</p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('register.firstName')} error={errors.firstName} errorValues={{ max: REGISTER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} autoComplete="given-name" aria-describedby={describedBy} invalid={invalid} {...register('firstName')} />}
          </Field>
          <Field label={t('register.lastName')} error={errors.lastName} errorValues={{ max: REGISTER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} autoComplete="family-name" aria-describedby={describedBy} invalid={invalid} {...register('lastName')} />}
          </Field>
        </div>
        <Field label={t('register.email')} error={errors.email} errorValues={{ max: REGISTER_MAX.email }} hint={t('register.emailHint')}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" autoComplete="email" dir="ltr" aria-describedby={describedBy} invalid={invalid} {...register('email')} />
          )}
        </Field>
        <Button type="submit" loading={registerUser.isPending} className="w-full">
          {registerUser.isPending ? t('register.submitting') : t('register.submit')}
        </Button>
      </form>
      <p className="text-center text-sm text-gray-600 dark:text-gray-400">
        {t('register.haveAccount')}{' '}
        <Link href="/sign-in" className="font-medium text-brand-500 hover:underline dark:text-brand-200">
          {t('signIn.submit')}
        </Link>
      </p>
    </div>
  );
}
