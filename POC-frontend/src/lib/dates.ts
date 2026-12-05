// data-model.md §8, §10 — calendar dates never shift by time zone; Arabic uses Western digits.
export type AppLocale = 'en' | 'ar';

export const formatLocale = (locale: AppLocale | string): string => (locale === 'ar' ? 'ar-u-nu-latn' : 'en');

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's calendar date in UTC as YYYY-MM-DD. */
export function utcToday(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
}

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(ymd: string, days: number): string {
  const date = parseYmd(ymd);
  date.setUTCDate(date.getUTCDate() + days);
  return utcToday(date);
}

export function formatDate(ymd: string | null | undefined, locale: AppLocale | string): string {
  if (!ymd) return '';
  return new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(parseYmd(ymd.slice(0, 10)));
}

export function formatInstant(iso: string | null | undefined, locale: AppLocale | string, timeZone?: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone }).format(
    new Date(iso),
  );
}
