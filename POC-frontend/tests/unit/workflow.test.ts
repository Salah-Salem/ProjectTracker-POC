import { describe, expect, it } from 'vitest';
import {
  PROJECT_TRANSITIONS,
  TASK_STATUSES,
  TASK_TRANSITIONS,
  isOpenTaskStatus,
  taskStatusGroup,
} from 'lib/workflow';

// data-model.md §4 (mirrors spec 002 data-model TaskWorkflow / ProjectWorkflow).
describe('TASK_TRANSITIONS', () => {
  it.each([
    ['New', ['ToDo', 'InProgress', 'Blocked']],
    ['ToDo', ['InProgress', 'Blocked']],
    ['InProgress', ['ToDo', 'InReview', 'Blocked', 'Resolved']],
    ['InReview', ['InProgress', 'Blocked', 'Resolved']],
    ['Blocked', ['ToDo', 'InProgress']],
    ['Resolved', ['Closed', 'Reopened']],
    ['Closed', ['Reopened']],
    ['Reopened', ['ToDo', 'InProgress', 'Blocked', 'Resolved']],
  ] as const)('%s → %j', (from, to) => {
    expect(TASK_TRANSITIONS[from]).toEqual(to);
  });

  it('covers all eight statuses', () => {
    expect(Object.keys(TASK_TRANSITIONS).sort()).toEqual([...TASK_STATUSES].sort());
  });
});

describe('PROJECT_TRANSITIONS', () => {
  it.each([
    ['New', ['Active', 'OnHold']],
    ['Active', ['OnHold', 'Resolved', 'Closed']],
    ['OnHold', ['Active']],
    ['Resolved', ['Closed']],
    ['Closed', ['Active']],
    ['Archived', []],
  ] as const)('%s → %j', (from, to) => {
    expect(PROJECT_TRANSITIONS[from].map((t) => t.to)).toEqual(to);
  });

  it('marks reopening a closed project as Admin-only', () => {
    expect(PROJECT_TRANSITIONS.Closed).toEqual([{ to: 'Active', adminOnly: true }]);
    expect(PROJECT_TRANSITIONS.Active.every((t) => !t.adminOnly)).toBe(true);
  });
});

describe('taskStatusGroup', () => {
  it.each([
    ['New', 'new'],
    ['ToDo', 'new'],
    ['InProgress', 'active'],
    ['InReview', 'active'],
    ['Blocked', 'active'],
    ['Resolved', 'resolved'],
    ['Closed', 'closed'],
    ['Reopened', 'active'],
  ] as const)('%s → %s', (status, group) => {
    expect(taskStatusGroup(status)).toBe(group);
  });
});

describe('isOpenTaskStatus', () => {
  it('treats everything except Resolved and Closed as open', () => {
    expect(TASK_STATUSES.filter(isOpenTaskStatus)).toEqual(['New', 'ToDo', 'InProgress', 'InReview', 'Blocked', 'Reopened']);
  });
});
