import { describe, expect, it } from 'vitest';
import {
  PROJECT_TRANSITIONS,
  TASK_STATUSES,
  TASK_TRANSITIONS,
  isOpenTaskStatus,
} from 'lib/workflow';

// data-model.md §4 (mirrors spec 002 data-model TaskWorkflow / ProjectWorkflow).
describe('TASK_TRANSITIONS', () => {
  it.each([
    ['New', ['ToDo', 'Active']],
    ['ToDo', ['Active']],
    ['Active', ['ToDo', 'Resolved']],
    ['Resolved', ['Closed', 'Active']],
    ['Closed', ['Active']],
  ] as const)('%s → %j', (from, to) => {
    expect(TASK_TRANSITIONS[from]).toEqual(to);
  });

  it('covers the five statuses, listed in workflow order', () => {
    expect(TASK_STATUSES).toEqual(['New', 'ToDo', 'Active', 'Resolved', 'Closed']);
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

describe('isOpenTaskStatus', () => {
  it('treats everything except Resolved and Closed as open', () => {
    expect(TASK_STATUSES.filter(isOpenTaskStatus)).toEqual(['New', 'ToDo', 'Active']);
  });
});
