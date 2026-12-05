'use client';

import { useTranslations } from 'next-intl';
import { MdBrightnessAuto, MdDarkMode, MdLightMode } from 'react-icons/md';
import { useUiStore } from 'stores/StoreProvider';
import type { Theme } from 'stores/ui-store';

const ORDER: Theme[] = ['light', 'dark', 'system'];
const ICONS = { light: MdLightMode, dark: MdDarkMode, system: MdBrightnessAuto };

/** Cycles light → dark → system; the choice persists in `pt-ui` (data-model.md §9). */
export function ThemeToggle() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const t = useTranslations('common.theme');
  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
  const Icon = ICONS[theme];
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={t('toggle', { next: t(next) })}
      title={`${t('label')}: ${t(theme)}`}
      className="rounded-xl p-2 text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}
