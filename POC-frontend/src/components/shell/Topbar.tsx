'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MdMenu } from 'react-icons/md';
import { useUiStore } from 'stores/StoreProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

/** Top bar: mobile menu button, language switcher, theme toggle and the user menu slot. */
export function Topbar({ userMenu }: { userMenu?: ReactNode }) {
  const open = useUiStore((s) => s.mobileNavOpen);
  const setOpen = useUiStore((s) => s.setMobileNav);
  const t = useTranslations('nav');
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-gray-100 bg-white/90 px-4 py-3 backdrop-blur md:px-6 dark:border-navy-700 dark:bg-navy-900/90">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('openMenu')}
        aria-expanded={open}
        aria-controls="mobile-nav"
        className="rounded-xl p-2 text-navy-700 hover:bg-gray-100 md:hidden dark:text-white dark:hover:bg-navy-700"
      >
        <MdMenu aria-hidden="true" className="h-6 w-6" />
      </button>
      <div className="ms-auto flex items-center gap-1">
        <LanguageSwitcher remember />
        <ThemeToggle />
        {userMenu}
      </div>
    </header>
  );
}
