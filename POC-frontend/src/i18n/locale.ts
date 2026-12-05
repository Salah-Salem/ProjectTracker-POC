// data-model.md §10 — pure locale resolution (used by src/i18n/request.ts and the tests).
export const LOCALES = ['en', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'pt_locale';

export const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'ar';
export const dirOf = (locale: Locale): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');

/** Cookie → first supported Accept-Language entry (by quality) → en. */
export function resolveLocale(cookie: string | undefined | null, acceptLanguage: string | undefined | null): Locale {
  if (isLocale(cookie)) return cookie;
  if (acceptLanguage) {
    const ranked = acceptLanguage
      .split(',')
      .map((part, index) => {
        const [tag, ...params] = part.trim().split(';');
        const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
        const quality = q ? Number(q.slice(2)) : 1;
        return { lang: tag.trim().toLowerCase().split('-')[0], quality: Number.isFinite(quality) ? quality : 0, index };
      })
      .filter((e) => e.lang && e.quality > 0)
      .sort((a, b) => b.quality - a.quality || a.index - b.index);
    const hit = ranked.find((e) => isLocale(e.lang));
    if (hit) return hit.lang as Locale;
  }
  return DEFAULT_LOCALE;
}
