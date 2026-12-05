'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { MdExpandMore, MdLogout, MdPerson } from 'react-icons/md';
import { useMe, useSignOut } from 'features/auth/hooks';
import { Skeleton } from 'components/ui';
import { UserAvatar } from 'features/profile/UserAvatar';

/** Display name, role label, My profile and Sign out (FR-002, FR-005). */
export function UserMenu() {
  const me = useMe();
  const signOut = useSignOut();
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const firstItem = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItem.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  if (!me.data) return <Skeleton className="h-9 w-32" />;
  const user = me.data;
  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${user.displayName} — ${t('nav.userMenu')}`}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-start hover:bg-gray-100 dark:hover:bg-navy-700"
      >
        <UserAvatar user={user} />
        <span className="sr-only flex-col sm:not-sr-only sm:flex">
          <bdi className="text-sm font-medium leading-tight text-navy-700 dark:text-white">{user.displayName}</bdi>
          <span className="text-xs leading-tight text-gray-600 dark:text-gray-400">{t(`enums.role.${user.role}`)}</span>
        </span>
        <MdExpandMore aria-hidden="true" className="h-5 w-5 text-gray-500" />
      </button>
      {open && (
        <div id={menuId} role="menu" className="absolute end-0 top-full z-40 mt-2 w-56 rounded-xl border border-gray-100 bg-white p-1 shadow-lg dark:border-navy-700 dark:bg-navy-800">
          <p className="truncate px-3 py-2 text-xs text-gray-600 dark:text-gray-400" dir="ltr">
            {user.email}
          </p>
          <Link
            ref={firstItem}
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
          >
            <MdPerson aria-hidden="true" className="h-4 w-4" />
            {t('profile.menu')}
          </Link>
          <button
            type="button"
            role="menuitem"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-navy-700"
          >
            <MdLogout aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
            {signOut.isPending ? t('auth.userMenu.signingOut') : t('auth.userMenu.signOut')}
          </button>
        </div>
      )}
    </div>
  );
}
