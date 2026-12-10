'use client';

import { useLocale, useTranslations } from 'next-intl';
import { MdTranslate } from 'react-icons/md';
import { api } from 'lib/api/client';
import { isLocale, type Locale } from 'i18n/locale';
import { useUiStore } from 'stores/StoreProvider';

// Each language is named in its own language, so these are not translated (spec FR-034).
const NAMES: Record<Locale, { label: string; lang: Locale }> = {
  en: { label: 'English', lang: 'en' },
  ar: { label: 'العربية', lang: 'ar' },
};

/**
 * Switches language and reloads the page so every part of it is rendered in the new language. When signed in
 * (`remember`), the choice is also saved on the account so emails sent to the user are in that language.
 */
export function LanguageSwitcher({ remember = false }: { remember?: boolean }) {
  const raw = useLocale();
  const current: Locale = isLocale(raw) ? raw : 'en';
  const other: Locale = current === 'ar' ? 'en' : 'ar';
  const setLocale = useUiStore((s) => s.setLocale);
  const t = useTranslations('common.language');
  return (
    <button
      type="button"
      onClick={() => {
        setLocale(other, () => {
          // Best effort: saving the preference never blocks or fails the switch; reload once it settles
          // so the request is not cancelled by the navigation.
          const save = remember
            ? api.PUT('/api/users/me/language', { body: { language: other } }).catch(() => undefined)
            : Promise.resolve();
          void save.finally(() => window.location.reload());
        });
      }}
      aria-label={`${t('switchTo')}: ${NAMES[other].label}`}
      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
    >
      <MdTranslate aria-hidden="true" className="h-5 w-5" />
      <span lang={NAMES[other].lang}>{NAMES[other].label}</span>
    </button>
  );
}
