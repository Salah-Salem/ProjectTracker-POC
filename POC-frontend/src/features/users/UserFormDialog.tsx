'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ROLES, type Role, type User } from 'lib/api/types';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Dialog, Field, FormError, Input, Select, useToast } from 'components/ui';
import { useEditUser, useInviteUser } from './hooks';
import { USER_MAX, editSchema, inviteSchema, type EditForm, type InviteForm } from './schemas';

type Props = { open: boolean; onClose: () => void } & ({ mode: 'invite' } | { mode: 'edit'; user: User; isSelf: boolean });

/** Invite a user (POST /api/users) or edit names, job title and role (PUT /api/users/{id}). */
export function UserFormDialog(props: Props) {
  // Mounting the form only while open gives fresh defaults every time.
  if (!props.open) return null;
  return props.mode === 'invite' ? <InviteForm onClose={props.onClose} /> : <EditFormBody onClose={props.onClose} user={props.user} isSelf={props.isSelf} />;
}

function RoleSelect({ id, describedBy, invalid, disabled, register }: { id: string; describedBy?: string; invalid: boolean; disabled?: boolean; register: object }) {
  const tEnums = useTranslations('enums.role');
  return (
    <Select id={id} aria-describedby={describedBy} invalid={invalid} disabled={disabled} {...register}>
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {tEnums(r)}
        </option>
      ))}
    </Select>
  );
}

function InviteForm({ onClose }: { onClose: () => void }) {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const toast = useToast();
  const invite = useInviteUser();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', firstName: '', lastName: '', jobTitle: '', role: 'Member' } });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    invite.mutate(
      { ...values, role: values.role as Role },
      {
        onSuccess: (user) => {
          toast.success('users.invite.done', { email: user.email });
          onClose();
        },
        onError: (err) =>
          setFormError(
            applyApiError(err, setError, {
              fields: ['email', 'firstName', 'lastName', 'jobTitle', 'role'],
              conflictField: { field: 'email', messageKey: 'users.errors.emailTaken' },
            }),
          ),
      },
    );
  });

  return (
    <Dialog
      open
      onClose={onClose}
      busy={invite.isPending}
      title={t('invite.title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={invite.isPending}>
            {tc('cancel')}
          </Button>
          <Button type="submit" form="invite-user-form" loading={invite.isPending}>
            {t('invite.submit')}
          </Button>
        </>
      }
    >
      <form id="invite-user-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('invite.body')}</p>
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <Field label={t('fields.email')} error={errors.email} errorValues={{ max: USER_MAX.email }}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" dir="ltr" autoComplete="off" aria-describedby={describedBy} invalid={invalid} data-autofocus {...register('email')} />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fields.firstName')} error={errors.firstName} errorValues={{ max: USER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('firstName')} />}
          </Field>
          <Field label={t('fields.lastName')} error={errors.lastName} errorValues={{ max: USER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('lastName')} />}
          </Field>
        </div>
        <Field label={t('fields.jobTitle')} optional error={errors.jobTitle} errorValues={{ max: USER_MAX.name }}>
          {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('jobTitle')} />}
        </Field>
        <Field label={t('fields.role')} error={errors.role}>
          {({ id, describedBy, invalid }) => <RoleSelect id={id} describedBy={describedBy} invalid={invalid} register={register('role')} />}
        </Field>
      </form>
    </Dialog>
  );
}

function EditFormBody({ onClose, user, isSelf }: { onClose: () => void; user: User; isSelf: boolean }) {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const toast = useToast();
  const edit = useEditUser(user.id);
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<EditForm>({
    resolver: zodResolver(editSchema),
    defaultValues: { firstName: user.firstName, lastName: user.lastName, displayName: user.displayName, jobTitle: user.jobTitle ?? '', role: user.role },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    edit.mutate(
      { ...values, role: values.role as Role },
      {
        onSuccess: () => {
          toast.success('users.edit.done', { name: values.displayName });
          onClose();
        },
        onError: (err) =>
          setFormError(
            applyApiError(err, setError, {
              fields: ['firstName', 'lastName', 'displayName', 'jobTitle', 'role'],
              conflictField: { field: 'role', messageKey: 'users.errors.lastAdmin' },
            }),
          ),
      },
    );
  });

  return (
    <Dialog
      open
      onClose={onClose}
      busy={edit.isPending}
      title={t('edit.title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={edit.isPending}>
            {tc('cancel')}
          </Button>
          <Button type="submit" form="edit-user-form" loading={edit.isPending}>
            {tc('save')}
          </Button>
        </>
      }
    >
      <form id="edit-user-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <p className="text-sm text-gray-600 dark:text-gray-400" dir="ltr">
          {user.email}
        </p>
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fields.firstName')} error={errors.firstName} errorValues={{ max: USER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} data-autofocus {...register('firstName')} />}
          </Field>
          <Field label={t('fields.lastName')} error={errors.lastName} errorValues={{ max: USER_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('lastName')} />}
          </Field>
        </div>
        <Field label={t('fields.displayName')} error={errors.displayName} errorValues={{ max: USER_MAX.name }}>
          {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('displayName')} />}
        </Field>
        <Field label={t('fields.jobTitle')} optional error={errors.jobTitle} errorValues={{ max: USER_MAX.name }}>
          {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} {...register('jobTitle')} />}
        </Field>
        <Field label={t('fields.role')} error={errors.role} hint={isSelf ? t('edit.ownRole') : undefined}>
          {({ id, describedBy, invalid }) => <RoleSelect id={id} describedBy={describedBy} invalid={invalid} disabled={isSelf} register={register('role')} />}
        </Field>
      </form>
    </Dialog>
  );
}
