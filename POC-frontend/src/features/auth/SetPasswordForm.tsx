'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Field, FormError, Input } from 'components/ui';
import { useSetPassword } from './hooks';
import { AuthNotice } from './AuthNotice';
import { PasswordRules } from './PasswordRules';
import { setPasswordSchema, type SetPasswordValues } from './schemas';

export type SetPasswordMode = 'activate' | 'reset';

/** True when the service rejected the link itself (research R8; AuthService.InvalidLink). */
const isInvalidLink = (err: unknown) => err instanceof ApiError && err.kind === 'Validation' && Object.keys(err.fieldErrors).some((k) => k.toLowerCase() === 'token');

/** FR-009: set a password from an emailed link (activation, invitation or reset). */
export function SetPasswordForm({ mode, email, token }: { mode: SetPasswordMode; email: string | null; token: string | null }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const setPassword = useSetPassword(mode);
  const rulesId = useId();
  const [invalidLink, setInvalidLink] = useState(!email || !token);
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<SetPasswordValues>({ resolver: zodResolver(setPasswordSchema), defaultValues: { newPassword: '', confirm: '' } });
  const password = useWatch({ control, name: 'newPassword' });

  if (invalidLink) {
    return (
      <AuthNotice
        tone="error"
        title={t('invalidLink.title')}
        body={t(`invalidLink.${mode}`)}
        actions={
          mode === 'reset'
            ? [
                { href: '/forgot-password', label: t('invalidLink.newResetLink') },
                { href: '/sign-in', label: t('common.backToSignIn') },
              ]
            : [
                { href: '/sign-in', label: t('common.backToSignIn') },
                { href: '/forgot-password', label: t('invalidLink.forgot') },
              ]
        }
      />
    );
  }

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    setPassword.mutate(
      { email: email!, token: token!, newPassword: values.newPassword },
      {
        onSuccess: () => router.replace(`/sign-in?reason=${mode === 'activate' ? 'activated' : 'password-reset'}`),
        onError: (err) => {
          if (isInvalidLink(err)) return setInvalidLink(true);
          setFormError(applyApiError(err, setError, { fields: ['newPassword'], fieldHints: { newPassword: 'errors.field.newPassword.weak' } }));
        },
      },
    );
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t(`setPassword.${mode}.title`)}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {t(`setPassword.${mode}.subtitle`)}{' '}
          <bdi dir="ltr" className="font-medium text-navy-700 dark:text-white">
            {email}
          </bdi>
        </p>
      </div>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <Field label={t('setPassword.newPassword')} error={errors.newPassword}>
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
        <Field label={t('setPassword.confirm')} error={errors.confirm}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="password" autoComplete="new-password" aria-describedby={describedBy} invalid={invalid} {...register('confirm')} />
          )}
        </Field>
        <Button type="submit" loading={setPassword.isPending} className="w-full">
          {setPassword.isPending ? t('setPassword.submitting') : t(`setPassword.${mode}.submit`)}
        </Button>
      </form>
    </div>
  );
}
