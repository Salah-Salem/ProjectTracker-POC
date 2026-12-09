import type {
  ChartData,
  Comment,
  DashboardSummary,
  HistoryEntry,
  Member,
  ProjectDetail,
  Role,
  Task,
  TaskStatus,
  Team,
  TimeLog,
  User,
  UserSummary,
} from 'lib/api/types';

// Shared fixtures for flow tests (tasks.md T022). Two projects (WEB, OPS), one team per project,
// tasks in every status, comments, time logs and dashboard figures. `freshDb()` returns a deep
// copy so tests can mutate it.

export const NOW = '2026-12-05T10:00:00Z';

export const people = {
  admin: { id: 'u-admin', displayName: 'Ada Admin', email: 'admin@example.test', firstName: 'Ada', lastName: 'Admin', hasPhoto: false },
  pm: { id: 'u-pm', displayName: 'Paul Manager', email: 'pm@example.test', firstName: 'Paul', lastName: 'Manager', hasPhoto: false },
  tl: { id: 'u-tl', displayName: 'Tara Leader', email: 'tl@example.test', firstName: 'Tara', lastName: 'Leader', hasPhoto: false },
  member: { id: 'u-mem', displayName: 'Mona Member', email: 'member@example.test', firstName: 'Mona', lastName: 'Member', hasPhoto: false },
  other: { id: 'u-other', displayName: 'Omar Other', email: 'other@example.test', firstName: 'Omar', lastName: 'Other', hasPhoto: false },
} satisfies Record<string, UserSummary>;

export type RoleKey = 'admin' | 'pm' | 'tl' | 'member';
export const roleOf: Record<RoleKey, Role> = {
  admin: 'Admin',
  pm: 'ProjectManager',
  tl: 'TeamLeader',
  member: 'Member',
};

export function me(role: RoleKey): User {
  const p = people[role];
  const [firstName, lastName] = p.displayName.split(' ');
  return {
    ...p,
    pendingEmail: null,
    firstName,
    lastName,
    firstNameAr: null,
    lastNameAr: null,
    phoneNumber: null,
    jobTitle: null,
    preferredLanguage: null,
    hasPhoto: false,
    role: roleOf[role],
    isActive: true,
    invitationAccepted: true,
    notificationPreferences: { DueDateReminder: true, ProjectMembership: true },
    createdAt: '2026-11-01T00:00:00Z',
  };
}

function project(id: number, key: string, name: string, over: Partial<ProjectDetail> = {}): ProjectDetail {
  return {
    id,
    key,
    name,
    description: `${name} description`,
    status: 'Active',
    completedAt: null,
    projectManager: people.pm,
    isArchived: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    version: 1,
    taskCounts: { new: 2, toDo: 2, active: 4, resolved: 1, closed: 1, overdue: 1 },
    memberCount: 4,
    teamCount: 1,
    estimatedMinutes: 600,
    loggedMinutes: 150,
    ...over,
  };
}

// WEB-1..8 keep their ids; the old In progress / In review / Blocked / Reopened tasks are Active now, as after the
// UnifyTaskStatuses migration.
const STATUSES: TaskStatus[] = ['New', 'ToDo', 'Active', 'Active', 'Active', 'Resolved', 'Closed', 'Active'];

function task(id: number, projectId: number, key: string, status: TaskStatus, over: Partial<Task> = {}): Task {
  return {
    id,
    key,
    projectId,
    teamId: projectId === 1 ? 1 : null,
    title: `Task ${key}`,
    description: null,
    status,
    priority: 'Medium',
    assignee: people.member,
    reporter: people.pm,
    startDate: null,
    dueDate: '2026-12-20',
    estimatedMinutes: 120,
    loggedMinutes: 0,
    labels: [],
    allowSelfAssignment: false,
    isOverdue: false,
    resolvedAt: null,
    createdAt: '2026-11-10T00:00:00Z',
    updatedAt: '2026-11-10T00:00:00Z',
    version: 1,
    ...over,
  };
}

function build() {
  const projects = [project(1, 'WEB', 'Website'), project(2, 'OPS', 'Operations', { projectManager: people.other })];
  const teams: Team[] = [
    { id: 1, projectId: 1, name: 'Frontend', description: null, teamLeader: people.tl, memberCount: 2, isArchived: false, version: 1 },
    { id: 2, projectId: 2, name: 'Infra', description: null, teamLeader: null, memberCount: 0, isArchived: false, version: 1 },
  ];
  const members: Record<number, Member[]> = {
    1: [
      { user: people.pm, role: 'ProjectManager', joinedAt: NOW, teams: [] },
      { user: people.tl, role: 'TeamLeader', joinedAt: NOW, teams: [{ id: 1, name: 'Frontend' }] },
      { user: people.member, role: 'Member', joinedAt: NOW, teams: [{ id: 1, name: 'Frontend' }] },
      { user: people.other, role: 'Member', joinedAt: NOW, teams: [] },
    ],
    2: [{ user: people.other, role: 'ProjectManager', joinedAt: NOW, teams: [] }],
  };
  const tasks: Task[] = [
    ...STATUSES.map((s, i) => task(i + 1, 1, `WEB-${i + 1}`, s)),
    task(9, 1, 'WEB-9', 'New', { assignee: null, allowSelfAssignment: true, title: 'Pick me up' }),
    task(10, 1, 'WEB-10', 'ToDo', { isOverdue: true, dueDate: '2026-12-01', title: 'Late task' }),
    task(11, 2, 'OPS-1', 'New', { assignee: people.other, teamId: 2 }),
  ];
  const history: Record<number, HistoryEntry[]> = {
    3: [
      { kind: 'Status', oldValue: 'New', newValue: 'Active', note: null, changedBy: people.member, changedAt: '2026-11-11T09:00:00Z' },
      { kind: 'Assignment', oldValue: null, newValue: people.member.displayName, note: null, changedBy: people.pm, changedAt: '2026-11-10T09:00:00Z' },
    ],
  };
  const comments: Record<number, Comment[]> = {
    3: [
      { id: 1, taskId: 3, author: people.member, content: 'Started on this.', createdAt: NOW, updatedAt: NOW, canEdit: true },
      { id: 2, taskId: 3, author: people.pm, content: 'Thanks!', createdAt: NOW, updatedAt: NOW, canEdit: false },
    ],
  };
  const timeLogs: TimeLog[] = [
    { id: 1, taskId: 3, taskKey: 'WEB-3', user: people.member, workDate: '2026-12-04', durationMinutes: 90, description: 'Login form', createdAt: '2026-12-04T12:00:00Z', updatedAt: '2026-12-04T12:00:00Z' },
    { id: 2, taskId: 3, taskKey: 'WEB-3', user: people.member, workDate: '2026-11-20', durationMinutes: 60, description: null, createdAt: '2026-11-20T12:00:00Z', updatedAt: '2026-11-20T12:00:00Z' },
  ];
  const summary: DashboardSummary = {
    scope: 'System',
    projects: { total: 2, new: 0, active: 2, resolved: 0, closed: 0 },
    tasks: { total: 11, new: 3, toDo: 2, active: 4, resolved: 1, closed: 1, overdue: 1, assignedToMe: 3 },
    upcomingDeadlines: [],
    loggedMinutesInRange: 150,
  };
  const chart = (labels: string[], name: string, values: number[]): ChartData => ({ labels, series: [{ name, values }] });
  const charts: Record<string, ChartData> = {
    'projects-by-status': chart(['New', 'Active', 'OnHold', 'Resolved', 'Closed'], 'Projects', [0, 2, 0, 0, 0]),
    'tasks-by-status': chart(['New', 'ToDo', 'Active', 'Resolved', 'Closed'], 'Tasks', [3, 2, 4, 1, 1]),
    'tasks-by-priority': chart(['Low', 'Medium', 'High', 'Critical'], 'Tasks', [0, 11, 0, 0]),
    workload: chart([people.member.displayName, people.tl.displayName], 'Open tasks', [7, 0]),
    effort: { labels: ['WEB', 'OPS'], series: [{ name: 'Estimated', values: [600, 0] }, { name: 'Logged', values: [150, 0] }] },
    'overdue-by-project': chart(['WEB', 'OPS'], 'Overdue tasks', [1, 0]),
    'time-summary': chart(['2026-11-30', '2026-12-01'], 'Minutes', [90, 60]),
  };
  const users: User[] = [
    me('admin'),
    me('pm'),
    me('tl'),
    me('member'),
    { ...me('member'), ...people.other, firstName: 'Omar', lastName: 'Other', isActive: false },
    { ...me('member'), id: 'u-pending', displayName: 'Penny Pending', firstName: 'Penny', lastName: 'Pending', email: 'pending@example.test', invitationAccepted: false },
  ];
  return { projects, teams, members, tasks, history, comments, timeLogs, summary, charts, users, nextId: 100 };
}

export type Db = ReturnType<typeof build>;
export function freshDb(): Db {
  return build();
}
