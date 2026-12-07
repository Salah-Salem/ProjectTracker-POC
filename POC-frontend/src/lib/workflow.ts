import type { ProjectStatus, TaskStatus } from 'lib/api/types';

// Mirrored from the service's TaskWorkflow (UI hints only; the service has the final say).
// Five statuses, in workflow order. This order is used everywhere a list of statuses is shown.
export const TASK_STATUSES: readonly TaskStatus[] = ['New', 'ToDo', 'Active', 'Resolved', 'Closed'];

export const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  New: ['ToDo', 'Active'],
  ToDo: ['Active'],
  Active: ['ToDo', 'Resolved'],
  Resolved: ['Closed', 'Active'], // Active again = reopen
  Closed: ['Active'], // reopen
};

export type ProjectTransition = { to: ProjectStatus; adminOnly?: boolean };

export const PROJECT_TRANSITIONS: Record<ProjectStatus, readonly ProjectTransition[]> = {
  New: [{ to: 'Active' }, { to: 'OnHold' }],
  Active: [{ to: 'OnHold' }, { to: 'Resolved' }, { to: 'Closed' }],
  OnHold: [{ to: 'Active' }],
  Resolved: [{ to: 'Closed' }],
  Closed: [{ to: 'Active', adminOnly: true }],
  Archived: [],
};

export const isOpenTaskStatus = (status: TaskStatus): boolean => status !== 'Resolved' && status !== 'Closed';
