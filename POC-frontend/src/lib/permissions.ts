import type { ProjectStatus, Role, TaskStatus } from 'lib/api/types';
import { PROJECT_TRANSITIONS, TASK_TRANSITIONS, isOpenTaskStatus } from 'lib/workflow';

// data-model.md §3 — capability rules. They only hide actions; the service always decides.
export type Me = { id: string; role: Role };
type Ref = { id: string } | null | undefined;
export type ProjectLike = { projectManager?: Ref; status: ProjectStatus; isArchived: boolean };
export type TeamLike = { id: number; teamLeader?: Ref };
export type TaskLike = {
  teamId?: number | null;
  assignee?: Ref;
  status: TaskStatus;
  allowSelfAssignment: boolean;
  isArchived?: boolean;
};
export type MemberLike = { user: { id: string }; teams: { id: number }[] };
/** Someone who can be picked in an assignee / team-member select (a project Member or an AssignableUser). */
export type PersonOption = { user: { id: string; displayName: string }; role: Role };
export type Target<S> = { status: S; override: boolean };

const CORRECTION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const isAdmin = (me: Me) => me.role === 'Admin';

export const isProjectPm = (me: Me, project: ProjectLike) => !!project.projectManager && project.projectManager.id === me.id;

export const leadsTeam = (me: Me, teams: readonly TeamLike[], teamId: number | null | undefined) =>
  teamId != null && teams.some((t) => t.id === teamId && t.teamLeader?.id === me.id);

const leadsAnyTeam = (me: Me, teams: readonly TeamLike[]) => teams.some((t) => t.teamLeader?.id === me.id);
/** Admin or the project's PM — they may pick any active non-Admin user. */
export const managesProject = (me: Me, project: ProjectLike) => isAdmin(me) || isProjectPm(me, project);

export const canCreateProject = (me: Me) => isAdmin(me);
export const canManageUsers = (me: Me) => isAdmin(me);

export const canChangeProjectStatus = (me: Me, project: ProjectLike) => managesProject(me, project) && !project.isArchived;

export function allowedProjectTargets(me: Me, project: ProjectLike): Target<ProjectStatus>[] {
  if (!canChangeProjectStatus(me, project)) return [];
  const normal = PROJECT_TRANSITIONS[project.status]
    .filter((t) => !t.adminOnly || isAdmin(me))
    .map((t) => ({ status: t.to, override: false }));
  if (isAdmin(me) && normal.some((t) => t.status === 'Closed')) normal.push({ status: 'Closed', override: true });
  return normal;
}

export const canArchiveProject = (me: Me, project: ProjectLike) => isAdmin(me) && !project.isArchived;

export const canSeeTimeSummary = (me: Me, project: ProjectLike, teams: readonly TeamLike[]) =>
  managesProject(me, project) || leadsAnyTeam(me, teams);

export const canCreateTask = (me: Me, project: ProjectLike, teams: readonly TeamLike[]) =>
  !project.isArchived && (managesProject(me, project) || leadsAnyTeam(me, teams));

/** FR-015: Admin or the project's PM create, edit and archive teams. */
export const canManageTeams = (me: Me, project: ProjectLike) => !project.isArchived && managesProject(me, project);

/** FR-015: Admin, the PM or the team's own leader change a team's members. */
export const canManageTeamMembers = (me: Me, project: ProjectLike, team: TeamLike & { isArchived: boolean }) =>
  !project.isArchived && !team.isArchived && (managesProject(me, project) || team.teamLeader?.id === me.id);

/** Removing a team member also removes them from the project, so only Admins and the PM may (not the team's leader). */
export const canRemoveTeamMembers = (me: Me, project: ProjectLike, team: TeamLike & { isArchived: boolean }) =>
  !project.isArchived && !team.isArchived && managesProject(me, project);

export const canEditTask = (me: Me, project: ProjectLike, teams: readonly TeamLike[], task: TaskLike) =>
  !project.isArchived && !task.isArchived && (managesProject(me, project) || leadsTeam(me, teams, task.teamId));

export const canArchiveTask = canEditTask;

export const canChangeStatus = (me: Me, project: ProjectLike, teams: readonly TeamLike[], task: TaskLike) =>
  canEditTask(me, project, teams, task) || (!project.isArchived && !task.isArchived && task.assignee?.id === me.id);

export function allowedTaskTargets(me: Me, project: ProjectLike, teams: readonly TeamLike[], task: TaskLike): Target<TaskStatus>[] {
  if (!canChangeStatus(me, project, teams, task)) return [];
  const normal = TASK_TRANSITIONS[task.status].map((s) => ({ status: s, override: false }));
  if (managesProject(me, project) && task.status !== 'Closed' && !normal.some((t) => t.status === 'Closed')) {
    normal.push({ status: 'Closed', override: true });
  }
  return normal;
}

export const canAssign = (me: Me, project: ProjectLike, teams: readonly TeamLike[], task: TaskLike) =>
  !project.isArchived && !task.isArchived && (managesProject(me, project) || leadsTeam(me, teams, task.teamId));

const notAdmin = (p: PersonOption) => p.role !== 'Admin';

/**
 * Who an assignee select offers; Admins are never offered.
 * Admin/PM: every active non-Admin user (`everyone`, from /api/users/assignable) — the service adds someone
 * outside the project to it. Until `everyone` loads they get the project members.
 * Team Leader: members of the task's team only (they can't add project members).
 */
export function assigneeOptions(
  me: Me,
  project: ProjectLike,
  teams: readonly TeamLike[],
  members: readonly (PersonOption & MemberLike)[],
  task: TaskLike,
  everyone?: readonly PersonOption[],
): PersonOption[] {
  if (!canAssign(me, project, teams, task)) return [];
  if (managesProject(me, project)) return (everyone ?? members).filter(notAdmin);
  return members.filter((m) => notAdmin(m) && m.teams.some((t) => t.id === task.teamId));
}

/**
 * Who an "Add team member" select offers: same sources as {@link assigneeOptions}, minus the people already on
 * this team or on another team of the project. Admin/PM pick from everyone; a Team Leader from the project's members.
 */
export function teamMemberCandidates(
  me: Me,
  project: ProjectLike,
  team: TeamLike & { isArchived: boolean },
  onTeam: readonly { user: { id: string } }[],
  members: readonly (PersonOption & MemberLike)[],
  everyone?: readonly PersonOption[],
): PersonOption[] {
  if (!canManageTeamMembers(me, project, team)) return [];
  // Already on this team, or on another (non-archived) team of the project: one team per project.
  const taken = new Set([
    ...onTeam.map((m) => m.user.id),
    ...members.filter((m) => m.teams.some((t) => t.id !== team.id)).map((m) => m.user.id),
  ]);
  const source = managesProject(me, project) ? (everyone ?? members) : members;
  return source.filter((p) => notAdmin(p) && !taken.has(p.user.id));
}

export const canSelfAssign = (task: TaskLike) =>
  task.allowSelfAssignment && !task.assignee && isOpenTaskStatus(task.status) && !task.isArchived;

export const canEditComment = (c: { canEdit: boolean }) => c.canEdit;

export const canDeleteComment = (me: Me, project: ProjectLike, c: { canEdit: boolean }) => c.canEdit || managesProject(me, project);

export function canEditTimeLog(me: Me, log: { user: { id: string }; createdAt: string }, now: Date = new Date()): boolean {
  if (isAdmin(me)) return true;
  return log.user.id === me.id && now.getTime() - new Date(log.createdAt).getTime() <= CORRECTION_WINDOW_MS;
}
