'use client';

import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import type { Member, Team } from 'lib/api/types';
import { applyApiError, type FormMessage } from 'lib/forms';
import { Button, Dialog, Field, FormError, Input, Select, Textarea, useToast } from 'components/ui';
import { useAssignableUsers } from 'features/users/hooks';
import { useCreateTeam, useUpdateTeam } from './hooks';
import { TEAM_MAX, teamSchema, type TeamForm } from './schemas';

const FIELDS = ['name', 'description', 'teamLeaderId'] as const;

type Props = { open: boolean; onClose: () => void; projectId: number; members: readonly Member[] } & ({ mode: 'create' } | { mode: 'edit'; team: Team });

/** Create (POST /api/projects/{id}/teams) or edit (PUT /api/teams/{id}) a team — Admin or the project's PM. */
export function TeamFormDialog(props: Props) {
  // Mounting the form only while open gives fresh defaults every time.
  if (!props.open) return null;
  return <TeamFormBody {...props} />;
}

function TeamFormBody(props: Props) {
  const { onClose, projectId, members } = props;
  const team = props.mode === 'edit' ? props.team : null;
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const toast = useToast();
  const create = useCreateTeam(projectId);
  const update = useUpdateTeam(projectId, team?.id ?? 0);
  const pending = create.isPending || update.isPending;
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<TeamForm>({
    resolver: zodResolver(teamSchema),
    defaultValues: { name: team?.name ?? '', description: team?.description ?? '', teamLeaderId: team?.teamLeader?.id ?? '' },
  });

  // Any active user with the TeamLeader role can lead (only Admin/PM open this dialog); one outside the project
  // joins it on save. The project's members stand in until the full list loads.
  // The leader joins the team, and a person is on at most one team per project: skip leaders already on another team.
  const everyone = useAssignableUsers(true);
  const onOtherTeam = new Set(members.filter((m) => m.teams.some((x) => x.id !== team?.id)).map((m) => m.user.id));
  const leaders = (everyone.data ?? members).filter((m) => m.role === 'TeamLeader' && !onOtherTeam.has(m.user.id));
  const currentLeader = team?.teamLeader && !leaders.some((m) => m.user.id === team.teamLeader!.id) ? team.teamLeader : null;
  const descriptionLength = useWatch({ control, name: 'description' })?.length ?? 0;

  const onError = (err: unknown) => {
    // 409s here are a duplicate name, an ineligible leader, an archived project or a stale version — show the service text.
    if (err instanceof ApiError && err.kind === 'Conflict') {
      setFormError({ messageKey: 'teams.errors.conflict', detail: err.detail });
      return;
    }
    setFormError(applyApiError(err, setError, { fields: FIELDS }));
  };

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const body = { name: values.name, description: values.description || null, teamLeaderId: values.teamLeaderId || null };
    if (team) {
      update.mutate(
        { ...body, version: team.version },
        {
          onSuccess: () => {
            toast.success('teams.form.updated', { name: values.name });
            onClose();
          },
          onError,
        },
      );
    } else {
      create.mutate(body, {
        onSuccess: (created) => {
          toast.success('teams.form.created', { name: created.name });
          onClose();
        },
        onError,
      });
    }
  });

  const formId = team ? 'edit-team-form' : 'create-team-form';
  return (
    <Dialog
      open
      onClose={onClose}
      busy={pending}
      title={team ? t('form.editTitle') : t('form.createTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {tc('cancel')}
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {team ? tc('save') : t('form.submit')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError messageKey={formError?.messageKey} detail={formError?.detail} />
        <Field label={t('fields.name')} error={errors.name} errorValues={{ max: TEAM_MAX.name }}>
          {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} data-autofocus {...register('name')} />}
        </Field>
        <Field
          label={t('fields.description')}
          optional
          error={errors.description}
          errorValues={{ max: TEAM_MAX.description }}
          hint={t('form.descriptionHint', { count: descriptionLength, max: TEAM_MAX.description })}
        >
          {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} {...register('description')} />}
        </Field>
        <Field label={t('fields.leader')} optional error={errors.teamLeaderId} hint={leaders.length === 0 ? t('form.noLeaders') : t('form.leaderHint')}>
          {({ id, describedBy, invalid }) => (
            <Select id={id} aria-describedby={describedBy} invalid={invalid} {...register('teamLeaderId')}>
              <option value="">{t('form.noLeader')}</option>
              {currentLeader && <option value={currentLeader.id}>{currentLeader.displayName}</option>}
              {leaders.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.displayName}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </form>
    </Dialog>
  );
}
