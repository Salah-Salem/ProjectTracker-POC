'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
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
 * Switches language in place: no navigation, so the address, query and form input are kept. When signed in
 * (`remember`), the choice is also saved on the account so emails sent to the user are in that language.
 */
export function LanguageSwitcher({ remember = false }: { remember?: boolean }) {
  const raw = useLocale();
  const current: Locale = isLocale(raw) ? raw : 'en';
  const other: Locale = current === 'ar' ? 'en' : 'ar';
  const router = useRouter();
  const setLocale = useUiStore((s) => s.setLocale);
  const t = useTranslations('common.language');
  return (
    <button
      type="button"
      onClick={() => {
        setLocale(other, () => router.refresh());
        // Best effort: the switch itself never waits for or fails on this.
        if (remember) void api.PUT('/api/users/me/language', { body: { language: other } }).catch(() => undefined);
      }}
      aria-label={`${t('switchTo')}: ${NAMES[other].label}`}
      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
    >
      <MdTranslate aria-hidden="true" className="h-5 w-5" />
      <span lang={NAMES[other].lang}>{NAMES[other].label}</span>
    </button>
  );
}
