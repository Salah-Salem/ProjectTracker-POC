'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { MdChevronLeft } from 'react-icons/md';
import { cx } from 'lib/cx';
import { useUiStore } from 'stores/StoreProvider';
import { NavLinks } from './NavLinks';
import { Logo } from './Logo';

/** Desktop sidebar (md and up), pinned to the inline-start side; collapse state persists. */
export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  const t = useTranslations('nav');
  return (
    <aside
      className={cx(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-e border-gray-100 bg-white px-3 py-5 transition-[width] md:flex dark:border-navy-700 dark:bg-navy-800',
        collapsed ? 'w-20' : 'w-64',
      )}
    >
      <Link href="/dashboard" className={cx('mb-6 flex items-center gap-2 px-2', collapsed && 'justify-center')}>
        <Logo compact={collapsed} />
      </Link>
      <nav aria-label={t('main')} className="flex-1 overflow-y-auto">
        <NavLinks collapsed={collapsed} />
      </nav>
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? t('expandSidebar') : t('collapseSidebar')}
        aria-expanded={!collapsed}
        className="mt-4 flex items-center justify-center rounded-xl p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-navy-700"
      >
        <MdChevronLeft aria-hidden="true" className={cx('h-5 w-5 transition-transform rtl:-scale-x-100', collapsed && 'rotate-180')} />
      </button>
    </aside>
  );
}
