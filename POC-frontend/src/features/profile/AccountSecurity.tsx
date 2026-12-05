'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { MdMarkEmailUnread } from 'react-icons/md';
import type { User } from 'lib/api/types';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Field, FormError, Input, useToast } from 'components/ui';
import { PasswordRules } from 'features/auth/PasswordRules';
import { useChangePassword, useRequestEmailChange } from './hooks';
import { PROFILE_MAX, emailSchema, passwordSchema, type EmailValues, type PasswordValues } from './schemas';
import { Section } from './Section';

/** Email change: the new address must be confirmed from a link sent to it (POST /api/users/me/email). */
export function EmailSection({ user }: { user: User }) {
  const t = useTranslations('profile.email');
  const toast = useToast();
  const request = useRequestEmailChange();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<EmailValues>({ resolver: zodResolver(emailSchema), defaultValues: { newEmail: '' } });

  const onSubmit = handleSubmit(({ newEmail }) => {
    setFormError(null);
    if (newEmail.toLowerCase() === user.email.toLowerCase()) return setError('newEmail', { type: 'same', message: 'profile.email.same' });
    request.mutate(newEmail, {
      onSuccess: () => {
        reset();
        toast.success('profile.email.sent', { email: newEmail });
      },
      onError: (err) =>
        setFormError(applyApiError(err, setError, { fields: ['newEmail'], conflictField: { field: 'newEmail', messageKey: 'profile.email.taken' } })),
    });
  });

  return (
    <Section id="profile-email" title={t('title')}>
      <dl className="flex flex-col gap-1 text-sm">
        <dt className="text-gray-600 dark:text-gray-400">{t('current')}</dt>
        <dd className="font-medium text-navy-700 dark:text-white" dir="ltr">
          {user.email}
        </dd>
      </dl>
      {user.pendingEmail && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          <MdMarkEmailUnread aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {t.rich('pending', {
              email: () => (
                <bdi dir="ltr" className="font-medium">
                  {user.pendingEmail}
                </bdi>
              ),
            })}
          </span>
        </p>
      )}
      <form noValidate onSubmit={onSubmit} className="mt-4 flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <Field label={t('new')} hint={t('hint')} error={errors.newEmail} errorValues={{ max: PROFILE_MAX.email }}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" dir="ltr" autoComplete="email" aria-describedby={describedBy} invalid={invalid} {...register('newEmail')} />
          )}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={request.isPending}>
            {t('submit')}
          </Button>
        </div>
      </form>
    </Section>
  );
}

/** Password change (POST /api/auth/change-password); the session is renewed with the new password. */
export function PasswordSection({ user }: { user: User }) {
  const t = useTranslations('profile.password');
  const toast = useToast();
  const router = useRouter();
  const change = useChangePassword();
  const rulesId = useId();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const password = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) => {
    setFormError(null);
    change.mutate(
      { email: user.email, currentPassword, newPassword },
      {
        onSuccess: ({ signedIn }) => {
          if (!signedIn) return router.replace('/sign-in?reason=password-reset');
          reset();
          toast.success('profile.password.done');
        },
        onError: (err) =>
          setFormError(
            applyApiError(err, setError, {
              fields: ['currentPassword', 'newPassword'],
              fieldHints: { currentPassword: 'profile.password.wrongCurrent', newPassword: 'errors.field.newPassword.weak' },
            }),
          ),
      },
    );
  });

  return (
    <Section id="profile-password" title={t('title')} description={t('hint')}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        {/* Lets password managers attach the new password to the right account. */}
        <input type="email" autoComplete="username" value={user.email} readOnly hidden />
        <Field label={t('current')} error={errors.currentPassword}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="password" autoComplete="current-password" aria-describedby={describedBy} invalid={invalid} {...register('currentPassword')} />
          )}
        </Field>
        <Field label={t('new')} error={errors.newPassword}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              aria-describedby={[describedBy, rulesId].filter(Boolean).join(' ')}
              invalid={invalid}
              {...register('newPassword')}
            />
          )}
        </Field>
        <PasswordRules id={rulesId} value={password ?? ''} />
        <Field label={t('confirm')} error={errors.confirm}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="password" autoComplete="new-password" aria-describedby={describedBy} invalid={invalid} {...register('confirm')} />
          )}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={change.isPending}>
            {t('submit')}
          </Button>
        </div>
      </form>
    </Section>
  );
}
