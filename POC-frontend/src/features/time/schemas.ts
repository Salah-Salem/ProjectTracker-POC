import { z } from 'zod';
import { utcToday } from 'lib/dates';
import { parseDuration } from 'lib/duration';

// data-model.md §5 "Time log".workDate, "Time log".duration, "Time log".description.
// Narrowing (tasks.md T089): the workDate maximum is computed when validating, from utcToday(),
// so a dialog left open past midnight UTC still uses the current UTC date.
export const TIME_MAX = { description: 1000 } as const;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export const timeLogSchema = z
  .object({
    workDate: z.string().min(1, 'validation.required'),
    hours: z.string(),
    minutes: z.string(),
    description: z.string().max(TIME_MAX.description, 'validation.maxLength'),
  })
  .superRefine((v, ctx) => {
    if (v.workDate && !YMD.test(v.workDate)) ctx.addIssue({ code: 'custom', path: ['workDate'], message: 'validation.dateInvalid' });
    else if (v.workDate > utcToday()) ctx.addIssue({ code: 'custom', path: ['workDate'], message: 'validation.dateFuture' });
    const d = parseDuration(v.hours, v.minutes);
    if (!d.ok) ctx.addIssue({ code: 'custom', path: ['minutes'], message: d.error });
  });
export type TimeLogValues = z.infer<typeof timeLogSchema>;
