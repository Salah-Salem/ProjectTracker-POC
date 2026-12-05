'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdAdd, MdGroups } from 'react-icons/md';
import type { ProjectDetail } from 'lib/api/types';
import { canManageTeams } from 'lib/permissions';
import { useFormat } from 'lib/use-format';
import { useCurrentUser } from 'features/auth/me';
import { useProjectMembers, useProjectTeams } from 'features/projects/hooks';
import { Button, Card, EmptyState, QueryState } from 'components/ui';
import { TeamFormDialog } from './TeamFormDialog';

/** Project "Teams" tab: the project's non-archived teams; Admin/PM can create one (FR-015). */
export function ProjectTeams({ project }: { project: ProjectDetail }) {
  const t = useTranslations('teams');
  const fmt = useFormat();
  const me = useCurrentUser();
  const teams = useProjectTeams(project.id);
  const canManage = !!me && canManageTeams(me, project);
  const members = useProjectMembers(project.id, canManage);
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => setCreating(true)} disabled={!members.data}>
            <MdAdd aria-hidden="true" className="h-5 w-5" />
            {t('list.newTeam')}
          </Button>
        </div>
      )}
      <QueryState
        query={teams}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState title={t('list.emptyTitle')} body={canManage ? t('list.emptyBodyManager') : t('list.emptyBody')} />}
      >
        {(data) => (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((team) => (
              <li key={team.id}>
                <Link href={`/teams/${team.id}`} className="block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-brand-500">
                  <Card className="flex h-full flex-col gap-2 transition hover:shadow-md">
                    <div className="flex items-center gap-2">
                      <MdGroups aria-hidden="true" className="h-5 w-5 shrink-0 text-brand-500" />
                      <bdi className="truncate font-bold text-navy-700 dark:text-white">{team.name}</bdi>
                    </div>
                    {team.description && (
                      <p className="line-clamp-2 text-sm text-gray-600 dark:text-gray-400">
                        <bdi>{team.description}</bdi>
                      </p>
                    )}
                    <dl className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-gray-600 dark:text-gray-400">
                      <div className="flex gap-1">
                        <dt>{t('fields.leader')}:</dt>
                        <dd className="font-medium text-navy-700 dark:text-white">{team.teamLeader ? <bdi>{team.teamLeader.displayName}</bdi> : t('detail.noLeader')}</dd>
                      </div>
                      <div className="flex gap-1">
                        <dt>{t('fields.members')}:</dt>
                        <dd className="font-medium text-navy-700 dark:text-white">{fmt.number(team.memberCount)}</dd>
                      </div>
                    </dl>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {canManage && members.data && (
        <TeamFormDialog mode="create" open={creating} onClose={() => setCreating(false)} projectId={project.id} members={members.data} />
      )}
    </div>
  );
}
