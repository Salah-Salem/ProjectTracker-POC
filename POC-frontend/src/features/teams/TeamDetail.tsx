'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MdArchive, MdChevronLeft, MdPersonAdd } from 'react-icons/md';
import { isApiError } from 'lib/api/client';
import type { ProjectDetail, TeamDetail as Team } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { canManageTeamMembers, canManageTeams, canRemoveTeamMembers, managesProject, teamMemberCandidates, type Me, type PersonOption } from 'lib/permissions';
import { useAssignableUsers } from 'features/users/hooks';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { UserAvatar } from 'features/profile/UserAvatar';
import { useProject, useProjectMembers } from 'features/projects/hooks';
import { Badge, Button, Card, ConfirmDialog, DataTable, Dialog, EmptyState, Field, FormError, QueryState, Select, SkeletonBlock, useToast } from 'components/ui';
import { useAddTeamMember, useArchiveTeam, useRemoveTeamMember, useTeam } from './hooks';
import { TeamFormDialog } from './TeamFormDialog';

type TeamMemberRow = NonNullable<Team['members']>[number];

/** `/teams/[teamId]` — team details, members and their workload (US2, FR-015/016). */
export function TeamDetail({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const query = useTeam(teamId);
  return (
    <QueryState query={query} notFound={{ backHref: '/projects', backLabel: t('detail.backToProjects') }}>
      {(team) => <WithProject team={team} />}
    </QueryState>
  );
}

function WithProject({ team }: { team: Team }) {
  const tc = useTranslations('common');
  const me = useCurrentUser();
  const project = useProject(team.projectId);
  if (!me || !project.data) return <SkeletonBlock label={tc('loading')} />;
  return <Loaded team={team} project={project.data} me={me} />;
}

function Loaded({ team, project, me }: { team: Team; project: ProjectDetail; me: Me }) {
  const t = useTranslations('teams');
  const canEdit = canManageTeams(me, project) && !team.isArchived;
  const canEditMembers = canManageTeamMembers(me, project, team);
  const canRemoveMembers = canRemoveTeamMembers(me, project, team);
  const members = useProjectMembers(project.id, canEdit || canEditMembers);
  // Admin/PM may add any active non-Admin user (the service adds them to the project); a TL only project members.
  const everyone = useAssignableUsers(canEditMembers && managesProject(me, project));
  const candidatesReady = !!members.data && (!managesProject(me, project) || !!everyone.data);
  const candidates = candidatesReady ? teamMemberCandidates(me, project, team, team.members ?? [], members.data ?? [], everyone.data) : undefined;
  const [editing, setEditing] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <Link href={`/projects/${project.id}?tab=teams`} className="inline-flex w-fit items-center gap-1 text-sm text-gray-600 hover:text-brand-500 dark:text-gray-400">
        <MdChevronLeft aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
        <bdi>{project.name}</bdi>
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">
              <span dir="ltr">{project.key}</span>
            </Badge>
            {team.isArchived && <Badge tone="gray">{t('detail.archived')}</Badge>}
          </div>
          <h1 className="text-2xl font-bold text-navy-700 dark:text-white">
            <bdi>{team.name}</bdi>
          </h1>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)} disabled={!members.data}>
              {t('detail.edit')}
            </Button>
            <ArchiveTeamButton team={team} />
          </div>
        )}
      </div>

      {team.isArchived && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-300">
          <MdArchive aria-hidden="true" className="h-5 w-5 shrink-0" />
          {t('detail.archivedBanner')}
        </p>
      )}

      <Card>
        <h2 className="mb-4 text-lg font-bold text-navy-700 dark:text-white">{t('detail.details')}</h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label={t('fields.leader')}>{team.teamLeader ? <bdi>{team.teamLeader.displayName}</bdi> : t('detail.noLeader')}</Item>
          <Item label={t('fields.members')}>{team.memberCount}</Item>
          {team.description && (
            <div className="sm:col-span-2">
              <Item label={t('fields.description')}>
                <span className="whitespace-pre-wrap">
                  <bdi>{team.description}</bdi>
                </span>
              </Item>
            </div>
          )}
        </dl>
      </Card>

      <MembersCard
        team={team}
        canEditMembers={canEditMembers}
        canRemoveMembers={canRemoveMembers}
        pmId={project.projectManager?.id}
        candidates={candidates}
        anyUser={managesProject(me, project)}
      />

      {canEdit && members.data && (
        <TeamFormDialog mode="edit" team={team} open={editing} onClose={() => setEditing(false)} projectId={project.id} members={members.data} />
      )}
    </div>
  );
}

type MembersCardProps = {
  team: Team;
  /** Add members: Admin, PM or the team's leader. */
  canEditMembers: boolean;
  /** Remove members (also removes them from the project): Admin or PM only. */
  canRemoveMembers: boolean;
  pmId?: string;
  candidates?: PersonOption[];
  anyUser: boolean;
};

function MembersCard({ team, canEditMembers, canRemoveMembers, pmId, candidates, anyUser }: MembersCardProps) {
  const t = useTranslations('teams');
  const fmt = useFormat();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<TeamMemberRow | null>(null);
  const rows = team.members ?? [];

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-navy-700 dark:text-white">{t('members.title')}</h2>
        {canEditMembers && (
          <Button size="sm" onClick={() => setAdding(true)} disabled={!canEditMembers}>
            <MdPersonAdd aria-hidden="true" className="h-4 w-4" />
            {t('members.add')}
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState title={t('members.empty')} />
      ) : (
        <DataTable
          dense
          rows={rows}
          dataKey="user.id"
          label={t('members.caption')}
          columns={[
            {
              id: 'person',
              header: t('members.person'),
              cell: (r) => (
                <div className="flex items-center gap-3">
                  <UserAvatar user={r.user} />
                  <div className="flex flex-col">
                    <span className="flex flex-wrap items-center gap-2">
                      <bdi className="font-medium text-navy-700 dark:text-white">{r.user.displayName}</bdi>
                      {team.teamLeader?.id === r.user.id && <Badge tone="blue">{t('members.leader')}</Badge>}
                    </span>
                    <span className="text-xs text-gray-600 dark:text-gray-400" dir="ltr">
                      {r.user.email}
                    </span>
                  </div>
                </div>
              ),
            },
            { id: 'openTasks', header: t('members.openTasks'), align: 'end', cell: (r) => fmt.number(r.openTasks) },
            { id: 'estimated', header: t('members.estimated'), align: 'end', cell: (r) => fmt.minutes(r.estimatedMinutes) },
            { id: 'logged', header: t('members.logged'), align: 'end', cell: (r) => fmt.minutes(r.loggedMinutes) },
            ...(canRemoveMembers
              ? [
                  {
                    id: 'actions',
                    header: t('members.actions'),
                    srOnlyHeader: true,
                    align: 'end' as const,
                    cell: (r: TeamMemberRow) => (
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(r)} aria-label={t('members.removeLabel', { name: r.user.displayName })}>
                        {t('members.remove')}
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {canEditMembers && candidates && <AddMemberDialog open={adding} onClose={() => setAdding(false)} team={team} candidates={candidates} anyUser={anyUser} />}
      {canRemoveMembers && <RemoveMemberDialog member={removing} onClose={() => setRemoving(null)} team={team} pmId={pmId} />}
    </Card>
  );
}

function AddMemberDialog({ open, onClose, ...rest }: { open: boolean; onClose: () => void; team: Team; candidates: PersonOption[]; anyUser: boolean }) {
  if (!open) return null;
  return <AddMemberBody onClose={onClose} {...rest} />;
}

/** `anyUser`: an Admin/PM picking from every active non-Admin user — someone outside the project joins it. */
function AddMemberBody({ onClose, team, candidates, anyUser }: { onClose: () => void; team: Team; candidates: PersonOption[]; anyUser: boolean }) {
  const t = useTranslations('teams');
  const tc = useTranslations('common');
  const tEnums = useTranslations('enums.role');
  const toast = useToast();
  const add = useAddTeamMember(team.projectId, team.id);
  const [userId, setUserId] = useState('');
  const [missing, setMissing] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!userId) {
      setMissing(true);
      return;
    }
    const name = candidates.find((m) => m.user.id === userId)?.user.displayName ?? '';
    add.mutate(userId, {
      onSuccess: () => {
        toast.success('teams.members.added', { name });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      busy={add.isPending}
      title={t('members.addTitle', { team: team.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={add.isPending}>
            {tc('cancel')}
          </Button>
          <Button type="submit" form="add-team-member-form" loading={add.isPending} disabled={candidates.length === 0}>
            {t('members.add')}
          </Button>
        </>
      }
    >
      <form id="add-team-member-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {add.isError && <FormError messageKey={errorMessageKey(add.error)} detail={isApiError(add.error) ? add.error.detail : undefined} />}
        {candidates.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('members.noCandidates')}</p>
        ) : (
          <Field label={t('members.person')} error={missing ? 'validation.required' : undefined} hint={anyUser ? t('members.addHintAnyUser') : t('members.addHint')}>
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                data-autofocus
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  setMissing(false);
                }}
              >
                <option value="">{t('members.choose')}</option>
                {candidates.map((m) => (
                  <option key={m.user.id} value={m.user.id}>
                    {m.user.displayName} · {tEnums(m.role)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </form>
    </Dialog>
  );
}

/**
 * Removing a team member also removes them from the project (the PM only leaves the team). If they still have
 * open tasks the service answers 409 with the list; the dialog shows it and the next confirm unassigns them.
 */
function RemoveMemberDialog({ member, onClose, team, pmId }: { member: TeamMemberRow | null; onClose: () => void; team: Team; pmId?: string }) {
  const t = useTranslations('teams.members');
  const toast = useToast();
  const remove = useRemoveTeamMember(team.projectId, team.id);
  const isLeader = !!member && team.teamLeader?.id === member.user.id;
  const isPm = !!member && member.user.id === pmId;
  const openTasks = isApiError(remove.error) ? remove.error.openTasks : undefined;
  const close = () => {
    remove.reset();
    onClose();
  };
  return (
    <ConfirmDialog
      open={!!member}
      danger
      busy={remove.isPending}
      title={t('removeTitle')}
      body={
        <>
          <p>{t(isPm ? 'removeBodyPm' : 'removeBody', { name: member?.user.displayName ?? '', team: team.name })}</p>
          {isLeader && <p className="mt-2 font-medium">{t('removeLeaderNote')}</p>}
        </>
      }
      confirmLabel={openTasks ? t('unassignAndRemove') : t('remove')}
      onCancel={close}
      onConfirm={() =>
        member &&
        remove.mutate(
          { userId: member.user.id, unassign: !!openTasks },
          {
            onSuccess: () => {
              toast.success(isPm ? 'teams.members.removed' : 'teams.members.removedFromProject', { name: member.user.displayName });
              close();
            },
          },
        )
      }
    >
      {openTasks ? (
        <div role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p>{t('openTasksIntro', { name: member?.user.displayName ?? '', count: openTasks.length })}</p>
          <ul className="mt-1 list-inside list-disc">
            {openTasks.map((task) => (
              <li key={task.id}>
                <bdi dir="ltr" className="font-mono">
                  {task.key}
                </bdi>{' '}
                <bdi>{task.title}</bdi>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        remove.isError && (
          <div className="mt-3">
            <FormError messageKey={errorMessageKey(remove.error)} detail={isApiError(remove.error) ? remove.error.detail : undefined} />
          </div>
        )
      )}
    </ConfirmDialog>
  );
}

function ArchiveTeamButton({ team }: { team: Team }) {
  const t = useTranslations('teams.archive');
  const router = useRouter();
  const toast = useToast();
  const archive = useArchiveTeam(team.projectId, team.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {t('button')}
      </Button>
      <ConfirmDialog
        open={open}
        danger
        busy={archive.isPending}
        title={t('confirmTitle')}
        body={t('confirmBody', { name: team.name })}
        confirmLabel={t('confirm')}
        onCancel={() => {
          archive.reset();
          setOpen(false);
        }}
        onConfirm={() =>
          archive.mutate(undefined, {
            onSuccess: () => {
              toast.success('teams.archive.done', { name: team.name });
              setOpen(false);
              router.push(`/projects/${team.projectId}?tab=teams`);
            },
          })
        }
      >
        {archive.isError && (
          <div className="mt-3">
            <FormError messageKey={errorMessageKey(archive.error)} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

function Item({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-sm text-navy-700 dark:text-white">{children}</dd>
    </div>
  );
}
