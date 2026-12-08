import { describe, expect, it } from 'vitest';
import { addDays, utcToday } from 'lib/dates';
import { taskFormDefaults, taskSchemaFor } from 'features/tasks/schemas';

// A start or due date that is set or changed cannot be before today (UTC); unchanged saved dates stay valid on edit.
const values = (dates: { startDate?: string; dueDate?: string }) => ({ ...taskFormDefaults, title: 'Task', ...dates });
const issuesOf = (result: ReturnType<ReturnType<typeof taskSchemaFor>['safeParse']>) =>
  result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}:${i.message}`);

describe('taskSchemaFor', () => {
  const today = utcToday();
  const yesterday = addDays(today, -1);

  it('create: accepts today, future dates and no dates', () => {
    const schema = taskSchemaFor();
    expect(schema.safeParse(values({ startDate: today, dueDate: today })).success).toBe(true);
    expect(schema.safeParse(values({ startDate: addDays(today, 1), dueDate: addDays(today, 7) })).success).toBe(true);
    expect(schema.safeParse(values({})).success).toBe(true);
  });

  it('create: refuses past start and due dates', () => {
    const issues = issuesOf(taskSchemaFor().safeParse(values({ startDate: yesterday, dueDate: yesterday })));
    expect(issues).toContain('startDate:validation.datePast');
    expect(issues).toContain('dueDate:validation.datePast');
  });

  it('refuses a due date before the start date', () => {
    const issues = issuesOf(taskSchemaFor().safeParse(values({ startDate: addDays(today, 5), dueDate: addDays(today, 2) })));
    expect(issues).toContain('dueDate:validation.dateRange');
  });

  it('edit: keeps unchanged past dates valid but refuses changing a date to the past', () => {
    const saved = { startDate: addDays(today, -10), dueDate: addDays(today, -5) };
    const schema = taskSchemaFor(saved);
    expect(schema.safeParse(values(saved)).success).toBe(true);
    expect(issuesOf(schema.safeParse(values({ ...saved, dueDate: yesterday })))).toContain('dueDate:validation.datePast');
    expect(issuesOf(schema.safeParse(values({ ...saved, startDate: yesterday })))).toContain('startDate:validation.datePast');
    expect(schema.safeParse(values({ ...saved, dueDate: today })).success).toBe(true);
  });
});
