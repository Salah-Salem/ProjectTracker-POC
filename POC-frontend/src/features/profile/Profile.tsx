'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { isLocale } from 'i18n/locale';
import { useUiStore } from 'stores/StoreProvider';
import { useMe } from 'features/auth/hooks';
import { isApiError } from 'lib/api/client';
import type { User } from 'lib/api/types';
import { applyApiError, errorMessageKey, type FormMessage } from 'lib/forms';
import { Badge, Button, Field, FormError, Input, QueryState, Select, useToast } from 'components/ui';
import { useRemovePhoto, useUpdateProfile, useUploadPhoto, profileBody } from './hooks';
import { LANGUAGES, PHOTO_ACCEPT, PROFILE_MAX, detailsSchema, photoProblem, type DetailsValues } from './schemas';
import { UserAvatar } from './UserAvatar';
import { EmailSection, PasswordSection } from './AccountSecurity';
import { Section } from './Section';

/** `/profile`: the signed-in user edits their own details, photo, email, password and email preferences. */
export function Profile() {
  const t = useTranslations('profile');
  const me = useMe();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('subtitle')}</p>
      </div>
      <QueryState query={me}>
        {(user) => (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-6">
              <PhotoSection user={user} />
              <DetailsSection user={user} />
            </div>
            <div className="flex flex-col gap-6">
              <EmailSection user={user} />
              <PasswordSection user={user} />
              <NotificationsSection user={user} />
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}

function PhotoSection({ user }: { user: User }) {
  const t = useTranslations('profile');
  const tEnums = useTranslations('enums.role');
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPhoto(user.id);
  const remove = useRemovePhoto(user.id);
  const [error, setError] = useState<FormMessage | null>(null);

  const onFile = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    // const problem = photoProblem(file);
    // if (problem) return setError({ messageKey: problem });
    upload.mutate(file, {
      onSuccess: () => toast.success('profile.photo.uploaded'),
      // A 400 names the reason on the `file` field (wrong extension, content not matching it…): show it, since a
      // file picker has no field to highlight.
      onError: (err) =>
        setError({
          messageKey: errorMessageKey(err) ?? 'errors.unavailable',
          detail: isApiError(err) ? (err.fieldErrors.file?.[0] ?? err.detail) : undefined,
        }),
    });
  };

  return (
    <Section id="profile-photo" title={t('photo.title')} description={t('photo.hint')}>
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar user={user} size="lg" alt={user.hasPhoto ? t('photo.alt', { name: user.displayName }) : ''} />
        <div className="flex min-w-0 flex-col gap-1">
          <bdi className="truncate text-base font-bold text-navy-700 dark:text-white">{user.displayName}</bdi>
          <span className="truncate text-sm text-gray-600 dark:text-gray-400" dir="ltr">
            {user.email}
          </span>
          <span>
            <Badge tone="blue">{tEnums(user.role)}</Badge>
          </span>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-3">
        <FormError messageKey={error?.messageKey} detail={error?.detail} />
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={PHOTO_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="photo-input"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button variant="secondary" loading={upload.isPending} disabled={remove.isPending} onClick={() => input.current?.click()}>
            {user.hasPhoto ? t('photo.change') : t('photo.upload')}
          </Button>
          {user.hasPhoto && (
            <Button
              variant="secondary"
              loading={remove.isPending}
              disabled={upload.isPending}
              onClick={() => {
                setError(null);
                remove.mutate(undefined, {
                  onSuccess: () => toast.success('profile.photo.removed'),
                  onError: (err) => setError({ messageKey: errorMessageKey(err) ?? 'errors.unavailable' }),
                });
              }}
            >
              {t('photo.remove')}
            </Button>
          )}
        </div>
        <p className="text-xs text-gray-600 dark:text-gray-400">{t('photo.rules')}</p>
      </div>
    </Section>
  );
}

const LANGUAGE_NAMES: Record<string, { label: string; lang: string }> = { en: { label: 'English', lang: 'en' }, ar: { label: 'العربية', lang: 'ar' } };

function DetailsSection({ user }: { user: User }) {
  const t = useTranslations('profile');
  const toast = useToast();
  const update = useUpdateProfile();
  const locale = useLocale();
  const router = useRouter();
  const setLocale = useUiStore((s) => s.setLocale);
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const language = (LANGUAGES as readonly string[]).includes(user.preferredLanguage ?? '') ? (user.preferredLanguage ?? '') : '';
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<DetailsValues>({
    resolver: zodResolver(detailsSchema),
    defaultValues: {
      firstName: user.firstName,
      lastName: user.lastName,
      firstNameAr: user.firstNameAr ?? '',
      lastNameAr: user.lastNameAr ?? '',
      displayName: user.displayName,
      jobTitle: user.jobTitle ?? '',
      phoneNumber: user.phoneNumber ?? '',
      preferredLanguage: language as DetailsValues['preferredLanguage'],
    },
  });

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    update.mutate(
      profileBody(user, {
        firstName: v.firstName,
        lastName: v.lastName,
        firstNameAr: v.firstNameAr || null,
        lastNameAr: v.lastNameAr || null,
        displayName: v.displayName,
        jobTitle: v.jobTitle || null,
        phoneNumber: v.phoneNumber || null,
        preferredLanguage: v.preferredLanguage || null,
      }),
      {
        onSuccess: (saved) => {
          reset({ ...v, displayName: saved.displayName });
          toast.success('profile.details.done');
          // The preferred language is the site's language too: show the site in the one just chosen.
          if (isLocale(saved.preferredLanguage) && saved.preferredLanguage !== locale) setLocale(saved.preferredLanguage, () => router.refresh());
        },
        onError: (err) =>
          setFormError(applyApiError(err, setError, { fields: ['firstName', 'lastName', 'firstNameAr', 'lastNameAr', 'displayName', 'jobTitle', 'phoneNumber', 'preferredLanguage'] })),
      },
    );
  });

  const max = { max: PROFILE_MAX.name };
  return (
    <Section id="profile-details" title={t('details.title')}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4" aria-labelledby="profile-details">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fields.firstName')} error={errors.firstName} errorValues={max}>
            {({ id, describedBy, invalid }) => <Input id={id} autoComplete="given-name" aria-describedby={describedBy} invalid={invalid} {...register('firstName')} />}
          </Field>
          <Field label={t('fields.lastName')} error={errors.lastName} errorValues={max}>
            {({ id, describedBy, invalid }) => <Input id={id} autoComplete="family-name" aria-describedby={describedBy} invalid={invalid} {...register('lastName')} />}
          </Field>
          <Field label={t('fields.firstNameAr')} optional error={errors.firstNameAr} errorValues={max}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} dir="rtl" lang="ar" autoComplete="off" aria-describedby={describedBy} invalid={invalid} {...register('firstNameAr')} />
            )}
          </Field>
          <Field label={t('fields.lastNameAr')} optional error={errors.lastNameAr} errorValues={max}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} dir="rtl" lang="ar" autoComplete="off" aria-describedby={describedBy} invalid={invalid} {...register('lastNameAr')} />
            )}
          </Field>
        </div>
        <p className="-mt-2 text-xs text-gray-600 dark:text-gray-400">{t('details.arabicNameHint')}</p>
        <Field label={t('fields.displayName')} hint={t('details.displayNameHint')} error={errors.displayName} errorValues={max}>
          {({ id, describedBy, invalid }) => <Input id={id} autoComplete="nickname" aria-describedby={describedBy} invalid={invalid} {...register('displayName')} />}
        </Field>
        <Field label={t('fields.jobTitle')} optional error={errors.jobTitle} errorValues={max}>
          {({ id, describedBy, invalid }) => <Input id={id} autoComplete="organization-title" aria-describedby={describedBy} invalid={invalid} {...register('jobTitle')} />}
        </Field>
        <Field label={t('fields.phoneNumber')} optional error={errors.phoneNumber} errorValues={{ max: PROFILE_MAX.phone }}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="tel" dir="ltr" autoComplete="tel" aria-describedby={describedBy} invalid={invalid} {...register('phoneNumber')} />
          )}
        </Field>
        <Field label={t('fields.preferredLanguage')} hint={t('details.languageHint')} error={errors.preferredLanguage}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} invalid={invalid} {...register('preferredLanguage')}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l} lang={l ? LANGUAGE_NAMES[l].lang : undefined}>
                  {l ? LANGUAGE_NAMES[l].label : t('details.languageNotSet')}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={!isDirty || update.isPending} onClick={() => reset()}>
            {t('discard')}
          </Button>
          <Button type="submit" loading={update.isPending}>
            {t('details.submit')}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function NotificationsSection({ user }: { user: User }) {
  const t = useTranslations('profile.notifications');
  const toast = useToast();
  const update = useUpdateProfile();
  const keys = Object.keys(user.notificationPreferences ?? {}).sort();
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => ({ ...user.notificationPreferences }));
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const dirty = keys.some((k) => prefs[k] !== user.notificationPreferences?.[k]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    update.mutate(profileBody(user, { notificationPreferences: prefs }), {
      onSuccess: () => toast.success('profile.notifications.done'),
      onError: (err) => setFormError({ messageKey: errorMessageKey(err) ?? 'errors.unavailable', detail: (err as { detail?: string }).detail }),
    });
  };

  return (
    <Section id="profile-notifications" title={t('title')} description={t('hint')}>
      {keys.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('none')}</p>
      ) : (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">{t('title')}</legend>
            {keys.map((key) => (
              <label key={key} className="flex items-start gap-3 text-sm text-navy-700 dark:text-white">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-brand-500"
                  checked={!!prefs[key]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{t.has(`categories.${key}.label`) ? t(`categories.${key}.label`) : key}</span>
                  {t.has(`categories.${key}.body`) && <span className="text-xs text-gray-600 dark:text-gray-400">{t(`categories.${key}.body`)}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-gray-600 dark:text-gray-400">{t('essential')}</p>
          <div className="flex justify-end">
            <Button type="submit" loading={update.isPending} disabled={!dirty}>
              {t('submit')}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}
