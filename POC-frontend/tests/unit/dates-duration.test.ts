import { describe, expect, it } from 'vitest';
import { addDays, formatDate, formatInstant, formatLocale, utcToday } from 'lib/dates';
import { formatMinutes, parseDuration, splitMinutes } from 'lib/duration';

// data-model.md §8, §10; research R12.
describe('utcToday', () => {
  it('uses the UTC calendar date, not the local one', () => {
    // 2026-12-05T23:30 in UTC−12 is already 2026-12-06 in UTC.
    expect(utcToday(new Date('2026-12-06T11:30:00Z'))).toBe('2026-12-06');
    // 2026-12-06T00:30 in UTC+14 is still 2026-12-05 in UTC.
    expect(utcToday(new Date('2026-12-05T10:30:00Z'))).toBe('2026-12-05');
  });
});

describe('addDays', () => {
  it('adds calendar days to a YYYY-MM-DD date', () => {
    expect(addDays('2026-12-05', -30)).toBe('2026-11-05');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('formatLocale', () => {
  it('uses Western digits for Arabic', () => {
    expect(formatLocale('en')).toBe('en');
    expect(formatLocale('ar')).toBe('ar-u-nu-latn');
  });
});

describe('formatDate', () => {
  it('never shifts a calendar date by time zone', () => {
    const text = formatDate('2026-12-05', 'en');
    expect(text).toContain('5');
    expect(text).toContain('2026');
    expect(text).not.toContain('4');
  });

  it('formats Arabic with Western digits', () => {
    const text = formatDate('2026-12-05', 'ar');
    expect(text).toMatch(/2026/);
    expect(text).not.toMatch(/[٠-٩]/);
  });

  it('returns an empty string for null', () => {
    expect(formatDate(null, 'en')).toBe('');
  });
});

describe('formatInstant', () => {
  it('formats an ISO instant in the given time zone', () => {
    expect(formatInstant('2026-12-05T10:15:00Z', 'en', 'UTC')).toMatch(/10:15/);
    expect(formatInstant('2026-12-05T10:15:00Z', 'ar', 'UTC')).not.toMatch(/[٠-٩]/);
  });
});

describe('parseDuration', () => {
  it.each([
    ['1', '30', 90],
    ['0', '1', 1],
    ['24', '0', 1440],
    ['', '45', 45],
    ['2', '', 120],
  ])('%s h %s m → %i minutes', (h, m, minutes) => {
    expect(parseDuration(h, m)).toEqual({ ok: true, minutes });
  });

  it.each([
    ['0', '0', 'validation.durationRange'],
    ['24', '1', 'validation.durationRange'],
    ['25', '0', 'validation.durationRange'],
    ['1', '60', 'validation.durationInvalid'],
    ['-1', '0', 'validation.durationInvalid'],
    ['1.5', '0', 'validation.durationInvalid'],
    ['x', '0', 'validation.durationInvalid'],
  ])('%s h %s m → %s', (h, m, error) => {
    expect(parseDuration(h, m)).toEqual({ ok: false, error });
  });

  it('can allow a zero estimate', () => {
    expect(parseDuration('0', '0', { min: 0, max: 1_000_000 })).toEqual({ ok: true, minutes: 0 });
  });
});

describe('splitMinutes / formatMinutes', () => {
  it('splits minutes into hours and minutes', () => {
    expect(splitMinutes(90)).toEqual({ h: 1, m: 30 });
    expect(splitMinutes(0)).toEqual({ h: 0, m: 0 });
  });

  it('formats with localized unit words', () => {
    expect(formatMinutes(90, { h: 'h', m: 'm' })).toBe('1 h 30 m');
    expect(formatMinutes(60, { h: 'h', m: 'm' })).toBe('1 h');
    expect(formatMinutes(0, { h: 'h', m: 'm' })).toBe('0 m');
    expect(formatMinutes(90, { h: 'س', m: 'د' })).toBe('1 س 30 د');
  });
});
