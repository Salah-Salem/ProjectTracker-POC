// data-model.md §7 "Cache map" — one place for every TanStack Query key.
export type Filters = Record<string, string | number | boolean | readonly string[] | null | undefined>;

export const qk = {
  me: () => ['me'] as const,
  projects: (filters: Filters = {}) => ['projects', filters] as const,
  projectsAll: () => ['projects'] as const,
  project: (id: number) => ['project', id] as const,
  projectMembers: (id: number) => ['project', id, 'members'] as const,
  projectTeams: (id: number) => ['project', id, 'teams'] as const,
  projectTimeSummary: (id: number, filters: Filters = {}) => ['project', id, 'time-summary', filters] as const,
  tasks: (projectId: number, filters: Filters = {}) => ['tasks', projectId, filters] as const,
  tasksOfProject: (projectId: number) => ['tasks', projectId] as const,
  tasksAll: () => ['tasks'] as const,
  myTasks: (filters: Filters = {}) => ['tasks', 'mine', filters] as const,
  availableTasks: (filters: Filters = {}) => ['tasks', 'available', filters] as const,
  task: (id: number) => ['task', id] as const,
  taskHistory: (id: number) => ['task', id, 'history'] as const,
  taskComments: (id: number, filters: Filters = {}) => ['task', id, 'comments', filters] as const,
  taskCommentsAll: (id: number) => ['task', id, 'comments'] as const,
  taskTimeLogs: (id: number, filters: Filters = {}) => ['task', id, 'time-logs', filters] as const,
  timeLogs: (filters: Filters = {}) => ['time-logs', filters] as const,
  timeLogsAll: () => ['time-logs'] as const,
  dashboard: (endpoint: string, filters: Filters = {}) => ['dashboard', endpoint, filters] as const,
  dashboardAll: () => ['dashboard'] as const,
  users: (filters: Filters = {}) => ['users', filters] as const,
  usersAll: () => ['users'] as const,
  userPhoto: (id: string) => ['user-photo', id] as const,
};
