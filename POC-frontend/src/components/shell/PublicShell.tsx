'use client';

import type { ReactNode } from 'react';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { Logo } from './Logo';

/** Public pages: a centred card with the theme toggle and language switcher, no app navigation. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between px-4 py-3 md:px-8">
        <span className="flex items-center gap-2">
          <Logo />
        </span>
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-100 sm:p-8 dark:bg-navy-800 dark:shadow-none">{children}</div>
      </main>
    </div>
  );
}
