'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { applyApiError, type FormMessage } from 'lib/forms';
import { canCreateProject } from 'lib/permissions';
import { useCurrentUser } from 'features/auth/me';
import { Button, Card, Field, FormError, Input, PermissionMessage, Select, SkeletonBlock, Textarea, useToast } from 'components/ui';
import { useCreateProject, useProjectManagers } from './hooks';
import { PROJECT_MAX, projectFormDefaults, projectSchema, type ProjectFormValues } from './schemas';

const FIELDS = ['name', 'description', 'projectManagerId'] as const;

/** Admin only (FR-011). Problem Details are mapped onto the fields (data-model.md §5). The key is server-generated. */
export function ProjectForm() {
  const t = useTranslations('projects');
  const tc = useTranslations('common');
  const me = useCurrentUser();
  const allowed = !!me && canCreateProject(me);
  const managers = useProjectManagers(allowed);
  const create = useCreateProject();
  const router = useRouter();
  const toast = useToast();
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<ProjectFormValues>({ resolver: zodResolver(projectSchema), defaultValues: projectFormDefaults, mode: 'onTouched' });
  const descriptionLength = useWatch({ control, name: 'description' })?.length ?? 0;

  if (!me) return <SkeletonBlock label={tc('loading')} />;
  if (!allowed) return <PermissionMessage />;

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    create.mutate(
      {
        name: v.name.trim(),
        description: v.description.trim() || null,
        projectManagerId: v.projectManagerId,
      },
      {
        onSuccess: (project) => {
          toast.success('projects.form.created');
          router.push(`/projects/${project.id}`);
        },
        onError: (err) => setFormError(applyApiError(err, setError, { fields: FIELDS })),
      },
    );
  });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('form.title')}</h1>
      <Card>
        <form noValidate onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
          </div>
          <Field label={t('fields.name')} error={errors.name} errorValues={{ max: PROJECT_MAX.name }}>
            {({ id, describedBy, invalid }) => <Input id={id} maxLength={PROJECT_MAX.name} aria-describedby={describedBy} invalid={invalid} {...register('name')} />}
          </Field>
          <Field label={t('fields.projectManager')} error={errors.projectManagerId}>
            {({ id, describedBy, invalid }) => (
              <Select id={id} aria-describedby={describedBy} invalid={invalid} disabled={managers.isPending} {...register('projectManagerId')}>
                <option value="">{t('form.chooseManager')}</option>
                {(managers.data?.items ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.displayName}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label={t('fields.description')}
            error={errors.description}
            errorValues={{ max: PROJECT_MAX.description }}
            hint={t('form.descriptionHint', { count: descriptionLength, max: PROJECT_MAX.description })}
            optional
            className="sm:col-span-2"
          >
            {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} {...register('description')} />}
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => router.back()}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={create.isPending}>
              {t('form.submit')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
