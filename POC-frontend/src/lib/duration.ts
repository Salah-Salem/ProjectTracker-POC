// data-model.md §8 — durations are whole minutes (time logs: 1–1440).
export type DurationResult = { ok: true; minutes: number } | { ok: false; error: 'validation.durationRange' | 'validation.durationInvalid' };

const WHOLE = /^\d+$/;

export function parseDuration(hours: string, minutes: string, opts: { min: number; max: number } = { min: 1, max: 1440 }): DurationResult {
  const h = hours.trim() === '' ? '0' : hours.trim();
  const m = minutes.trim() === '' ? '0' : minutes.trim();
  if (!WHOLE.test(h) || !WHOLE.test(m)) return { ok: false, error: 'validation.durationInvalid' };
  const hn = Number(h);
  const mn = Number(m);
  if (mn > 59) return { ok: false, error: 'validation.durationInvalid' };
  const total = hn * 60 + mn;
  if (total < opts.min || total > opts.max) return { ok: false, error: 'validation.durationRange' };
  return { ok: true, minutes: total };
}

export const splitMinutes = (total: number) => ({ h: Math.floor(total / 60), m: total % 60 });

/** 90 → "1 h 30 m"; the unit words come from the message catalogue. */
export function formatMinutes(total: number, units: { h: string; m: string }): string {
  const { h, m } = splitMinutes(Math.max(0, Math.round(total)));
  if (h === 0) return `${m} ${units.m}`;
  if (m === 0) return `${h} ${units.h}`;
  return `${h} ${units.h} ${m} ${units.m}`;
}
