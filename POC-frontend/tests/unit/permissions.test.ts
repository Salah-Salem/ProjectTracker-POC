import { describe, expect, it } from 'vitest';
import * as can from 'lib/permissions';
import type { Me, MemberLike, PersonOption, ProjectLike, TaskLike, TeamLike } from 'lib/permissions';

// data-model.md §3 — every capability rule, across the four roles.
const admin: Me = { id: 'admin', role: 'Admin' };
const pm: Me = { id: 'pm', role: 'ProjectManager' };
const otherPm: Me = { id: 'pm2', role: 'ProjectManager' };
const tl: Me = { id: 'tl', role: 'TeamLeader' };
const member: Me = { id: 'mem', role: 'Member' };

const project = (over: Partial<ProjectLike> = {}): ProjectLike => ({
  projectManager: { id: 'pm' },
  status: 'Active',
  isArchived: false,
  ...over,
});
const teams: TeamLike[] = [
  { id: 1, teamLeader: { id: 'tl' } },
  { id: 2, teamLeader: { id: 'someone' } },
];
const task = (over: Partial<TaskLike> = {}): TaskLike => ({
  teamId: 1,
  assignee: { id: 'mem' },
  status: 'InProgress',
  allowSelfAssignment: false,
  ...over,
});
const person = (id: string, role: PersonOption['role'], teamIds: number[] = []): PersonOption & MemberLike => ({
  user: { id, displayName: id },
  role,
  teams: teamIds.map((tid) => ({ id: tid })),
});
const members = [
  person('pm', 'ProjectManager'),
  person('tl', 'TeamLeader', [1]),
  person('mem', 'Member', [1]),
  person('x', 'Member', [2]),
  person('adm', 'Admin', [1]),
];
/** /api/users/assignable never includes Admins, but the rule filters them anyway. */
const everyone: PersonOption[] = [...members.filter((m) => m.role !== 'Admin'), person('out', 'Member'), person('adm2', 'Admin')];

describe('project capabilities', () => {
  it('isProjectPm / leadsTeam', () => {
    expect(can.isProjectPm(pm, project())).toBe(true);
    expect(can.isProjectPm(otherPm, project())).toBe(false);
    expect(can.isProjectPm(pm, project({ projectManager: null }))).toBe(false);
    expect(can.leadsTeam(tl, teams, 1)).toBe(true);
    expect(can.leadsTeam(tl, teams, 2)).toBe(false);
    expect(can.leadsTeam(tl, teams, null)).toBe(false);
  });

  it('canCreateProject: Admin only', () => {
    expect([admin, pm, tl, member].map(can.canCreateProject)).toEqual([true, false, false, false]);
  });

  it('canChangeProjectStatus: Admin or the project PM, not archived', () => {
    expect(can.canChangeProjectStatus(admin, project())).toBe(true);
    expect(can.canChangeProjectStatus(pm, project())).toBe(true);
    expect(can.canChangeProjectStatus(otherPm, project())).toBe(false);
    expect(can.canChangeProjectStatus(tl, project())).toBe(false);
    expect(can.canChangeProjectStatus(admin, project({ isArchived: true }))).toBe(false);
  });

  it('allowedProjectTargets: hides Admin-only reopen from the PM; override only for Admin closing', () => {
    expect(can.allowedProjectTargets(pm, project({ status: 'Closed' }))).toEqual([]);
    expect(can.allowedProjectTargets(admin, project({ status: 'Closed' }))).toEqual([{ status: 'Active', override: false }]);
    expect(can.allowedProjectTargets(pm, project({ status: 'Active' }))).toEqual([
      { status: 'OnHold', override: false },
      { status: 'Resolved', override: false },
      { status: 'Closed', override: false },
    ]);
    expect(can.allowedProjectTargets(admin, project({ status: 'Active' }))).toContainEqual({ status: 'Closed', override: true });
    expect(can.allowedProjectTargets(member, project())).toEqual([]);
  });

  it('canArchiveProject: Admin only and not already archived', () => {
    expect(can.canArchiveProject(admin, project())).toBe(true);
    expect(can.canArchiveProject(pm, project())).toBe(false);
    expect(can.canArchiveProject(admin, project({ isArchived: true }))).toBe(false);
  });

  it('canSeeTimeSummary: Admin, the PM, or a leader of a team in the project', () => {
    expect(can.canSeeTimeSummary(admin, project(), teams)).toBe(true);
    expect(can.canSeeTimeSummary(pm, project(), teams)).toBe(true);
    expect(can.canSeeTimeSummary(tl, project(), teams)).toBe(true);
    expect(can.canSeeTimeSummary(member, project(), teams)).toBe(false);
    expect(can.canSeeTimeSummary(otherPm, project(), teams)).toBe(false);
  });
});

describe('task capabilities', () => {
  it('canCreateTask: Admin, the PM, or a team leader; never on archived projects', () => {
    expect(can.canCreateTask(admin, project(), teams)).toBe(true);
    expect(can.canCreateTask(pm, project(), teams)).toBe(true);
    expect(can.canCreateTask(tl, project(), teams)).toBe(true);
    expect(can.canCreateTask(tl, project(), [{ id: 3, teamLeader: null }])).toBe(false);
    expect(can.canCreateTask(member, project(), teams)).toBe(false);
    expect(can.canCreateTask(admin, project({ isArchived: true }), teams)).toBe(false);
  });

  it('canEditTask / canArchiveTask: Admin, PM, or the leader of the task team', () => {
    for (const fn of [can.canEditTask, can.canArchiveTask]) {
      expect(fn(admin, project(), teams, task())).toBe(true);
      expect(fn(pm, project(), teams, task())).toBe(true);
      expect(fn(tl, project(), teams, task({ teamId: 1 }))).toBe(true);
      expect(fn(tl, project(), teams, task({ teamId: 2 }))).toBe(false);
      expect(fn(tl, project(), teams, task({ teamId: null }))).toBe(false);
      expect(fn(member, project(), teams, task())).toBe(false);
      expect(fn(pm, project({ isArchived: true }), teams, task())).toBe(false);
    }
  });

  it('canChangeStatus: editors and the assignee', () => {
    expect(can.canChangeStatus(member, project(), teams, task({ assignee: { id: 'mem' } }))).toBe(true);
    expect(can.canChangeStatus(member, project(), teams, task({ assignee: { id: 'x' } }))).toBe(false);
    expect(can.canChangeStatus(pm, project(), teams, task({ assignee: null }))).toBe(true);
  });

  it('allowedTaskTargets: workflow table, plus override-Closed for Admin and PM only', () => {
    const t = task({ status: 'InProgress' });
    expect(can.allowedTaskTargets(member, project(), teams, t)).toEqual([
      { status: 'ToDo', override: false },
      { status: 'InReview', override: false },
      { status: 'Blocked', override: false },
      { status: 'Resolved', override: false },
    ]);
    expect(can.allowedTaskTargets(pm, project(), teams, t)).toContainEqual({ status: 'Closed', override: true });
    expect(can.allowedTaskTargets(admin, project(), teams, t)).toContainEqual({ status: 'Closed', override: true });
    expect(can.allowedTaskTargets(tl, project(), teams, t)).not.toContainEqual(expect.objectContaining({ status: 'Closed' }));
    // Resolved → Closed is a normal transition, no override needed.
    expect(can.allowedTaskTargets(pm, project(), teams, task({ status: 'Resolved' }))).toEqual([
      { status: 'Closed', override: false },
      { status: 'Reopened', override: false },
    ]);
    // Already closed: no duplicate override entry.
    expect(can.allowedTaskTargets(pm, project(), teams, task({ status: 'Closed' }))).toEqual([{ status: 'Reopened', override: false }]);
    expect(can.allowedTaskTargets(member, project(), teams, task({ assignee: { id: 'x' } }))).toEqual([]);
  });

  it('canAssign and assigneeOptions', () => {
    expect(can.canAssign(admin, project(), teams, task())).toBe(true);
    expect(can.canAssign(pm, project(), teams, task())).toBe(true);
    expect(can.canAssign(tl, project(), teams, task({ teamId: 1 }))).toBe(true);
    expect(can.canAssign(tl, project(), teams, task({ teamId: 2 }))).toBe(false);
    expect(can.canAssign(member, project(), teams, task())).toBe(false);

    // Admins are never offered; until the full list loads, managers get the project members.
    expect(can.assigneeOptions(pm, project(), teams, members, task()).map((m) => m.user.id)).toEqual(['pm', 'tl', 'mem', 'x']);
    // Admin/PM: every active non-Admin user, including people outside the project.
    expect(can.assigneeOptions(pm, project(), teams, members, task(), everyone).map((m) => m.user.id)).toEqual(['pm', 'tl', 'mem', 'x', 'out']);
    expect(can.assigneeOptions(admin, project(), teams, members, task(), everyone).map((m) => m.user.id)).toContain('out');
    // TL: own team's members only, even when the full list is around.
    expect(can.assigneeOptions(tl, project(), teams, members, task({ teamId: 1 }), everyone).map((m) => m.user.id)).toEqual(['tl', 'mem']);
    expect(can.assigneeOptions(member, project(), teams, members, task(), everyone)).toEqual([]);
  });

  it('canSelfAssign: unassigned, open for self-assignment, not resolved or closed', () => {
    expect(can.canSelfAssign(task({ assignee: null, allowSelfAssignment: true, status: 'New' }))).toBe(true);
    expect(can.canSelfAssign(task({ assignee: { id: 'x' }, allowSelfAssignment: true }))).toBe(false);
    expect(can.canSelfAssign(task({ assignee: null, allowSelfAssignment: false }))).toBe(false);
    expect(can.canSelfAssign(task({ assignee: null, allowSelfAssignment: true, status: 'Resolved' }))).toBe(false);
    expect(can.canSelfAssign(task({ assignee: null, allowSelfAssignment: true, status: 'Closed' }))).toBe(false);
  });
});

describe('comment and time-log capabilities', () => {
  it('comments: edit follows the service flag; delete also for Admin and the PM', () => {
    expect(can.canEditComment({ canEdit: true })).toBe(true);
    expect(can.canEditComment({ canEdit: false })).toBe(false);
    expect(can.canDeleteComment(member, project(), { canEdit: true })).toBe(true);
    expect(can.canDeleteComment(member, project(), { canEdit: false })).toBe(false);
    expect(can.canDeleteComment(admin, project(), { canEdit: false })).toBe(true);
    expect(can.canDeleteComment(pm, project(), { canEdit: false })).toBe(true);
    expect(can.canDeleteComment(otherPm, project(), { canEdit: false })).toBe(false);
  });

  it('time logs: own entries within 7 days of creation, Admin always', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const log = (userId: string, createdAt: string) => ({ user: { id: userId }, createdAt });
    expect(can.canEditTimeLog(member, log('mem', '2026-12-04T12:00:00Z'), now)).toBe(true);
    expect(can.canEditTimeLog(member, log('mem', '2026-12-03T12:00:00Z'), now)).toBe(true); // exactly 7 days
    expect(can.canEditTimeLog(member, log('mem', '2026-12-03T11:59:00Z'), now)).toBe(false);
    expect(can.canEditTimeLog(member, log('x', '2026-12-09T12:00:00Z'), now)).toBe(false);
    expect(can.canEditTimeLog(pm, log('x', '2026-12-09T12:00:00Z'), now)).toBe(false);
    expect(can.canEditTimeLog(admin, log('x', '2020-01-01T00:00:00Z'), now)).toBe(true);
  });
});

describe('team member candidates', () => {
  const team = { id: 1, teamLeader: { id: 'tl' }, isArchived: false };
  const onTeam = [{ user: { id: 'tl' } }, { user: { id: 'mem' } }];

  // 'x' is on team 2 of the project: one team per project, so never offered for team 1.
  it('Admin/PM: every active non-Admin user not on this or another team of the project', () => {
    expect(can.teamMemberCandidates(pm, project(), team, onTeam, members, everyone).map((p) => p.user.id)).toEqual(['pm', 'out']);
    expect(can.teamMemberCandidates(admin, project(), team, onTeam, members, everyone).map((p) => p.user.id)).toEqual(['pm', 'out']);
  });

  it('Team Leader of the team: project members on no other team, never Admins', () => {
    expect(can.teamMemberCandidates(tl, project(), team, onTeam, members, everyone).map((p) => p.user.id)).toEqual(['pm']);
  });

  it("a member's own team still counts as theirs (not \"another team\")", () => {
    const team2 = { id: 2, teamLeader: undefined, isArchived: false };
    expect(can.teamMemberCandidates(pm, project(), team2, [{ user: { id: 'x' } }], members, everyone).map((p) => p.user.id)).toEqual(['pm', 'out']);
  });

  it('nobody else, and nothing on archived teams', () => {
    expect(can.teamMemberCandidates(member, project(), team, onTeam, members, everyone)).toEqual([]);
    expect(can.teamMemberCandidates(tl, project(), { ...team, teamLeader: { id: 'someone' } }, onTeam, members, everyone)).toEqual([]);
    expect(can.teamMemberCandidates(pm, project(), { ...team, isArchived: true }, onTeam, members, everyone)).toEqual([]);
  });
});

describe('team capabilities', () => {
  it('canManageTeams: Admin and the project PM only; never on archived projects', () => {
    expect(can.canManageTeams(admin, project())).toBe(true);
    expect(can.canManageTeams(pm, project())).toBe(true);
    expect(can.canManageTeams(otherPm, project())).toBe(false);
    expect(can.canManageTeams(tl, project())).toBe(false);
    expect(can.canManageTeams(member, project())).toBe(false);
    expect(can.canManageTeams(admin, project({ isArchived: true }))).toBe(false);
  });

  it('canRemoveTeamMembers: Admin or PM only (it also removes from the project); not when archived', () => {
    const own = { id: 1, teamLeader: { id: 'tl' }, isArchived: false };
    expect(can.canRemoveTeamMembers(admin, project(), own)).toBe(true);
    expect(can.canRemoveTeamMembers(pm, project(), own)).toBe(true);
    expect(can.canRemoveTeamMembers(tl, project(), own)).toBe(false);
    expect(can.canRemoveTeamMembers(member, project(), own)).toBe(false);
    expect(can.canRemoveTeamMembers(pm, project(), { ...own, isArchived: true })).toBe(false);
    expect(can.canRemoveTeamMembers(pm, project({ isArchived: true }), own)).toBe(false);
  });

  it("canManageTeamMembers: Admin, PM or the team's own leader; not when archived", () => {
    const own = { id: 1, teamLeader: { id: 'tl' }, isArchived: false };
    const other = { id: 2, teamLeader: { id: 'someone' }, isArchived: false };
    expect(can.canManageTeamMembers(admin, project(), other)).toBe(true);
    expect(can.canManageTeamMembers(pm, project(), other)).toBe(true);
    expect(can.canManageTeamMembers(tl, project(), own)).toBe(true);
    expect(can.canManageTeamMembers(tl, project(), other)).toBe(false);
    expect(can.canManageTeamMembers(member, project(), own)).toBe(false);
    expect(can.canManageTeamMembers(pm, project(), { ...own, isArchived: true })).toBe(false);
    expect(can.canManageTeamMembers(tl, project({ isArchived: true }), own)).toBe(false);
  });
});
