import type { ProjectStatus, TaskStatus } from 'lib/api/types';

// data-model.md §4 — mirrored from the service's TaskWorkflow / ProjectWorkflow (UI hints only).
export const TASK_STATUSES: readonly TaskStatus[] = [
  'New',
  'ToDo',
  'InProgress',
  'InReview',
  'Blocked',
  'Resolved',
  'Closed',
  'Reopened',
];

export const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  New: ['ToDo', 'InProgress', 'Blocked'],
  ToDo: ['InProgress', 'Blocked'],
  InProgress: ['ToDo', 'InReview', 'Blocked', 'Resolved'],
  InReview: ['InProgress', 'Blocked', 'Resolved'],
  Blocked: ['ToDo', 'InProgress'],
  Resolved: ['Closed', 'Reopened'],
  Closed: ['Reopened'],
  Reopened: ['ToDo', 'InProgress', 'Blocked', 'Resolved'],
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

export type TaskStatusGroup = 'new' | 'active' | 'resolved' | 'closed';

export function taskStatusGroup(status: TaskStatus): TaskStatusGroup {
  switch (status) {
    case 'New':
    case 'ToDo':
      return 'new';
    case 'Resolved':
      return 'resolved';
    case 'Closed':
      return 'closed';
    default:
      return 'active';
  }
}

export const isOpenTaskStatus = (status: TaskStatus): boolean => status !== 'Resolved' && status !== 'Closed';
