import { z } from 'zod';
import { utcToday } from 'lib/dates';
import { parseDuration } from 'lib/duration';

// data-model.md §5 "New / edit task".title, .description, .teamId, .priority, .assigneeId,
// .startDate, .dueDate, .estimate, .labels, .allowSelfAssignment (.version is kept by the form).
export const TASK_MAX = { title: 200, description: 10000, labels: 10, label: 30, note: 500, comment: 5000 } as const;
export const ESTIMATE_RANGE = { min: 0, max: 1_000_000 } as const;

export const parseLabels = (text: string) =>
  text
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);

export const taskSchema = z
  .object({
    title: z.string().trim().min(1, 'validation.required').max(TASK_MAX.title, 'validation.maxLength'),
    description: z.string().max(TASK_MAX.description, 'validation.maxLength'),
    teamId: z.string(),
    priority: z.enum(['Low', 'Medium', 'High', 'Critical']),
    assigneeId: z.string(),
    startDate: z.string(),
    dueDate: z.string(),
    estimateHours: z.string(),
    estimateMinutes: z.string(),
    labels: z.string(),
    allowSelfAssignment: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.startDate && v.dueDate && v.dueDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'validation.dateRange' });
    if (v.estimateHours.trim() || v.estimateMinutes.trim()) {
      const d = parseDuration(v.estimateHours, v.estimateMinutes, ESTIMATE_RANGE);
      if (!d.ok) ctx.addIssue({ code: 'custom', path: ['estimateMinutes'], message: d.error });
    }
    const labels = parseLabels(v.labels);
    if (labels.length > TASK_MAX.labels || labels.some((l) => l.length > TASK_MAX.label)) {
      ctx.addIssue({ code: 'custom', path: ['labels'], message: 'validation.labels' });
    }
  });
export type TaskFormValues = z.infer<typeof taskSchema>;

type TaskDates = Pick<TaskFormValues, 'startDate' | 'dueDate'>;

/**
 * A start or due date that is set or changed cannot be in the past (today, UTC, is allowed — the service uses the same date).
 * On edit, pass the task's saved dates: an unchanged past date stays valid so other fields can still be saved.
 * "Today" is read when validating, so a form left open past midnight UTC uses the current date. Filters are unaffected.
 */
export const taskSchemaFor = (original: TaskDates = { startDate: '', dueDate: '' }) =>
  taskSchema.superRefine((v, ctx) => {
    const today = utcToday();
    for (const field of ['startDate', 'dueDate'] as const) {
      if (v[field] && v[field] < today && v[field] !== original[field]) ctx.addIssue({ code: 'custom', path: [field], message: 'validation.datePast' });
    }
  });

export const taskFormDefaults: TaskFormValues = {
  title: '',
  description: '',
  teamId: '',
  priority: 'Medium',
  assigneeId: '',
  startDate: '',
  dueDate: '',
  estimateHours: '',
  estimateMinutes: '',
  labels: '',
  allowSelfAssignment: false,
};

/** Estimate in minutes, or null when both parts are empty. Call only after validation. */
export function estimateOf(v: Pick<TaskFormValues, 'estimateHours' | 'estimateMinutes'>): number | null {
  if (!v.estimateHours.trim() && !v.estimateMinutes.trim()) return null;
  const d = parseDuration(v.estimateHours, v.estimateMinutes, ESTIMATE_RANGE);
  return d.ok ? d.minutes : null;
}

// "Task status".status, .note, .override, .version — the control validates the note length.
export const statusNoteSchema = z.string().max(TASK_MAX.note, 'validation.maxLength');

// "Comment".content
export const commentSchema = z.object({
  content: z.string().trim().min(1, 'validation.required').max(TASK_MAX.comment, 'validation.maxLength'),
});
export type CommentValues = z.infer<typeof commentSchema>;
