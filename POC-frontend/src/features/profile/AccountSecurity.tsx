'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { MdLockClock, MdMarkEmailUnread } from 'react-icons/md';
import { ApiError } from 'lib/api/client';
import type { User } from 'lib/api/types';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Field, FormError, Input, PasswordInput, useToast } from 'components/ui';
import { PasswordRules } from 'features/auth/PasswordRules';
import { useChangePassword, useRequestEmailChange, useRequestPasswordChangeCode } from './hooks';
import {
  PASSWORD_CODE_LENGTH,
  PASSWORD_CODE_TTL_MS,
  PROFILE_MAX,
  codeSchema,
  emailSchema,
  passwordSchema,
  type CodeValues,
  type EmailValues,
  type PasswordValues,
} from './schemas';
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

/**
 * Seconds left until `deadline` (ms since epoch), ticking every second; 0 once passed, null without a deadline.
 * Capped at the code lifetime, since `now` may still hold an older tick right after a new deadline is set.
 */
function useSecondsLeft(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  if (deadline === null) return null;
  return Math.max(0, Math.min(PASSWORD_CODE_TTL_MS / 1000, Math.ceil((deadline - now) / 1000)));
}

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Password change with two-step verification. Step 1 checks the current password and emails a 6-digit security code
 * (POST /api/auth/change-password/code); step 2 sends the code with the new password (POST /api/auth/change-password).
 * The code works for 5 minutes and once only. Afterwards the session is renewed with the new password.
 */
export function PasswordSection({ user }: { user: User }) {
  const t = useTranslations('profile.password');
  const toast = useToast();
  const router = useRouter();
  const requestCode = useRequestPasswordChangeCode();
  const change = useChangePassword();
  const rulesId = useId();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  /** Set once a code was emailed: the password values it confirms and when it stops working. */
  const [pending, setPending] = useState<{ values: PasswordValues; deadline: number } | null>(null);
  const secondsLeft = useSecondsLeft(pending?.deadline ?? null);
  const expired = secondsLeft === 0;

  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const codeForm = useForm<CodeValues>({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } });
  const password = useWatch({ control: passwordForm.control, name: 'newPassword' });
  const errors = passwordForm.formState.errors;

  const sendCode = (values: PasswordValues, resend = false) => {
    setFormError(null);
    requestCode.mutate(values.currentPassword, {
      onSuccess: () => {
        // The service's expiresAt is authoritative; the countdown uses the local clock so clock skew can't shorten it.
        setPending({ values, deadline: Date.now() + PASSWORD_CODE_TTL_MS });
        codeForm.reset();
        toast.success(resend ? 'profile.password.code.resent' : 'profile.password.code.sent', { email: user.email });
      },
      onError: (err) => {
        setPending(null);
        setFormError(
          applyApiError(err, passwordForm.setError, {
            fields: ['currentPassword'],
            fieldHints: { currentPassword: 'profile.password.wrongCurrent' },
          }),
        );
      },
    });
  };

  const cancel = () => {
    setPending(null);
    setFormError(null);
    codeForm.reset();
  };

  const onSubmitPasswords = passwordForm.handleSubmit((values) => sendCode(values));

  const onSubmitCode = codeForm.handleSubmit(({ code }) => {
    if (!pending) return;
    setFormError(null);
    const { currentPassword, newPassword } = pending.values;
    change.mutate(
      { email: user.email, currentPassword, newPassword, code },
      {
        onSuccess: ({ signedIn }) => {
          if (!signedIn) return router.replace('/sign-in?reason=password-reset');
          setPending(null);
          passwordForm.reset();
          codeForm.reset();
          toast.success('profile.password.done');
        },
        onError: (err) => {
          // A wrong current password or a weak new password means going back to step 1 (the code stays valid).
          const passwordProblem =
            err instanceof ApiError && Object.keys(err.fieldErrors).some((k) => /^(currentPassword|newPassword)$/i.test(k));
          if (passwordProblem) {
            setPending(null);
            return setFormError(
              applyApiError(err, passwordForm.setError, {
                fields: ['currentPassword', 'newPassword'],
                fieldHints: { currentPassword: 'profile.password.wrongCurrent', newPassword: 'errors.field.newPassword.weak' },
              }),
            );
          }
          setFormError(applyApiError(err, codeForm.setError, { fields: ['code'], fieldHints: { code: 'profile.password.code.invalid' } }));
        },
      },
    );
  });

  return (
    <Section id="profile-password" title={t('title')} description={t('hint')}>
      <div className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <form noValidate onSubmit={onSubmitPasswords} className="flex flex-col gap-4">
          {/* Lets password managers attach the new password to the right account. */}
          <input type="email" autoComplete="username" value={user.email} readOnly hidden />
          <fieldset disabled={!!pending} className="flex flex-col gap-4 disabled:opacity-70">
            <Field label={t('current')} error={errors.currentPassword}>
              {({ id, describedBy, invalid }) => (
                <PasswordInput
                  id={id}
                  autoComplete="current-password"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  {...passwordForm.register('currentPassword')}
                />
              )}
            </Field>
            <Field label={t('new')} error={errors.newPassword}>
              {({ id, describedBy, invalid }) => (
                <PasswordInput
                  id={id}
                  autoComplete="new-password"
                  aria-describedby={[describedBy, rulesId].filter(Boolean).join(' ')}
                  invalid={invalid}
                  {...passwordForm.register('newPassword')}
                />
              )}
            </Field>
            <PasswordRules id={rulesId} value={password ?? ''} />
            <Field label={t('confirm')} error={errors.confirm}>
              {({ id, describedBy, invalid }) => (
                <PasswordInput
                  id={id}
                  autoComplete="new-password"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  {...passwordForm.register('confirm')}
                />
              )}
            </Field>
          </fieldset>
          {!pending && (
            <div className="flex justify-end">
              <Button type="submit" loading={requestCode.isPending}>
                {t('submit')}
              </Button>
            </div>
          )}
        </form>

        {pending && (
          <form noValidate onSubmit={onSubmitCode} className="flex flex-col gap-4 rounded-xl border border-gray-200 p-4 dark:border-navy-600">
            <p role="status" className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <MdLockClock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t.rich('code.instructions', {
                  email: () => (
                    <bdi dir="ltr" className="font-medium">
                      {user.email}
                    </bdi>
                  ),
                })}
              </span>
            </p>
            <Field
              label={t('code.label')}
              error={codeForm.formState.errors.code}
              hint={
                expired ? undefined : (
                  <span aria-live="off">{t('code.expiresIn', { time: mmss(secondsLeft ?? 0) })}</span>
                )
              }
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  maxLength={PASSWORD_CODE_LENGTH}
                  aria-describedby={describedBy}
                  invalid={invalid}
                  disabled={expired}
                  className="max-w-48 tracking-[0.4em]"
                  {...codeForm.register('code')}
                />
              )}
            </Field>
            {expired && (
              <p role="alert" className="text-sm font-medium text-amber-700 dark:text-amber-300">
                {t('code.expired')}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={cancel} disabled={change.isPending}>
                {t('code.cancel')}
              </Button>
              <Button
                variant="secondary"
                onClick={() => sendCode(pending.values, true)}
                loading={requestCode.isPending}
                disabled={change.isPending}
              >
                {t('code.resend')}
              </Button>
              <Button type="submit" loading={change.isPending} disabled={expired || requestCode.isPending}>
                {t('code.verify')}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Section>
  );
}
