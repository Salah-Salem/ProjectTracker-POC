'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cx } from 'lib/cx';
import { useCurrentUser } from 'features/auth/me';
import { NAV_ITEMS, isActive } from './nav-items';

export function NavLinks({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const me = useCurrentUser();
  const items = NAV_ITEMS.filter((i) => !i.roles || (me && i.roles.includes(me.role)));
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ key, href, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <li key={key}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? t(key) : undefined}
              className={cx(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
                active
                  ? 'bg-brand-50 text-brand-600 dark:bg-navy-700 dark:text-white'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-navy-700 dark:text-gray-300 dark:hover:bg-navy-700 dark:hover:text-white',
                collapsed && 'justify-center',
              )}
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span className={cx(collapsed && 'sr-only')}>{t(key)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
