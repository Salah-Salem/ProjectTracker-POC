import type { QueryClient } from '@tanstack/react-query';
import { qk } from './query-keys';

// data-model.md §7 "Cache map" — what each mutation invalidates (prefix matching).
const all = (qc: QueryClient, keys: readonly (readonly unknown[])[]) =>
  Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey }))).then(() => undefined);

export const invalidate = {
  projectCreated: (qc: QueryClient) => all(qc, [qk.projectsAll()]),
  projectChanged: (qc: QueryClient, projectId: number) => all(qc, [qk.project(projectId), qk.projectsAll(), qk.dashboardAll()]),
  /** Team edits change the team list, each member's `teams`, the project's teamCount and the team itself. */
  teamChanged: (qc: QueryClient, projectId: number, teamId?: number) =>
    all(qc, [qk.projectTeams(projectId), qk.projectMembers(projectId), qk.project(projectId), ...(teamId ? [qk.team(teamId)] : []), qk.dashboardAll()]),
  // Assigning someone outside the project makes them a member, so the member list is refreshed too.
  taskChanged: (qc: QueryClient, projectId: number, taskId?: number) =>
    all(qc, [
      qk.tasksOfProject(projectId),
      ...(taskId ? [qk.task(taskId)] : []),
      qk.project(projectId),
      qk.projectMembers(projectId),
      qk.dashboardAll(),
    ]),
  taskWorkflow: (qc: QueryClient, taskId: number) => all(qc, [qk.task(taskId), qk.tasksAll(), qk.dashboardAll()]),
  comments: (qc: QueryClient, taskId: number) => all(qc, [qk.taskCommentsAll(taskId)]),
  timeLogs: (qc: QueryClient, taskId: number, projectId?: number) =>
    all(qc, [qk.task(taskId), qk.timeLogsAll(), ...(projectId ? [qk.project(projectId)] : []), qk.dashboardAll()]),
};
