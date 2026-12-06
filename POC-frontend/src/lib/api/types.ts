import type { components } from './schema';

// Friendly aliases over the generated spec 002 contract types (research R5).
type S = components['schemas'];

export type Role = S['SystemRole'];
export type ProjectStatus = S['ProjectStatus'];
export type TaskStatus = S['TaskStatus'];
export type Priority = S['Priority'];
export type ProblemDetails = Partial<S['ProblemDetails']>;
export type UserSummary = S['UserSummary'];
export type AssignableUser = S['AssignableUser'];
export type User = S['User'];
export type Project = S['Project'];
export type ProjectDetail = S['ProjectDetail'];
export type ProjectPage = S['ProjectPage'];
export type Member = S['Member'];
export type Team = S['Team'];
export type TeamDetail = S['TeamDetail'];
export type TeamRequest = S['TeamRequest'];
export type Task = S['Task'];
export type TaskPage = S['TaskPage'];
export type HistoryEntry = S['HistoryEntry'];
export type Comment = S['Comment'];
export type CommentPage = S['CommentPage'];
export type TimeLog = S['TimeLog'];
export type TimeLogPage = S['TimeLogPage'];
export type TimeSummary = S['TimeSummary'];
export type DashboardSummary = S['DashboardSummary'];
export type ChartData = S['ChartData'];
export type UserPage = S['UserPage'];
export type Notification = S['Notification'];
export type NotificationPage = S['NotificationPage'];

export type CreateProjectRequest = S['CreateProjectRequest'];
export type CreateTaskRequest = S['CreateTaskRequest'];
export type UpdateTaskRequest = S['UpdateTaskRequest'];
export type RegisterRequest = S['RegisterRequest'];

export const ROLES: readonly Role[] = ['Admin', 'ProjectManager', 'TeamLeader', 'Member'];
export const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High', 'Critical'];
export const PROJECT_STATUSES: readonly ProjectStatus[] = ['New', 'Active', 'OnHold', 'Resolved', 'Closed', 'Archived'];
