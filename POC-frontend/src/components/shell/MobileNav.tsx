'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { MdClose } from 'react-icons/md';
import { useUiStore } from 'stores/StoreProvider';
import { NavLinks } from './NavLinks';
import { Logo } from './Logo';

/** Below `md`: a drawer opening from the inline-start side (data-model.md §9 `mobileNavOpen`). */
export function MobileNav() {
  const open = useUiStore((s) => s.mobileNavOpen);
  const setOpen = useUiStore((s) => s.setMobileNav);
  const pathname = usePathname();
  const t = useTranslations('nav');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname, setOpen]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 md:hidden">
      <div className="absolute inset-0 bg-navy-900/50" aria-hidden="true" onClick={() => setOpen(false)} />
      <div id="mobile-nav" role="dialog" aria-modal="true" aria-label={t('main')} className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col bg-white px-3 py-5 shadow-xl dark:bg-navy-800">
        <div className="mb-6 flex items-center justify-between px-2">
          <span className="flex items-center gap-2">
            <Logo />
          </span>
          <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label={t('closeMenu')} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-navy-700">
            <MdClose aria-hidden="true" className="h-6 w-6" />
          </button>
        </div>
        <nav aria-label={t('main')}>
          <NavLinks onNavigate={() => setOpen(false)} />
        </nav>
      </div>
    </div>
  );
}
