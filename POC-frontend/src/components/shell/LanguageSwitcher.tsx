'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { MdTranslate } from 'react-icons/md';
import { isLocale, type Locale } from 'i18n/locale';
import { useUiStore } from 'stores/StoreProvider';

// Each language is named in its own language, so these are not translated (spec FR-034).
const NAMES: Record<Locale, { label: string; lang: Locale }> = {
  en: { label: 'English', lang: 'en' },
  ar: { label: 'العربية', lang: 'ar' },
};

/** Switches language in place: no navigation, so the address, query and form input are kept. */
export function LanguageSwitcher() {
  const raw = useLocale();
  const current: Locale = isLocale(raw) ? raw : 'en';
  const other: Locale = current === 'ar' ? 'en' : 'ar';
  const router = useRouter();
  const setLocale = useUiStore((s) => s.setLocale);
  const t = useTranslations('common.language');
  return (
    <button
      type="button"
      onClick={() => setLocale(other, () => router.refresh())}
      aria-label={`${t('switchTo')}: ${NAMES[other].label}`}
      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
    >
      <MdTranslate aria-hidden="true" className="h-5 w-5" />
      <span lang={NAMES[other].lang}>{NAMES[other].label}</span>
    </button>
  );
}
