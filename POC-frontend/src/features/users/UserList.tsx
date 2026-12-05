'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MdPersonAdd, MdSearch } from 'react-icons/md';
import { ROLES, type Role, type User } from 'lib/api/types';
import { canManageUsers } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { Badge, Button, Card, EmptyState, Input, Pagination, PermissionMessage, QueryState, Select, SkeletonBlock } from 'components/ui';
import { useCurrentUser } from 'features/auth/me';
import { USER_PAGE_SIZE, useUsers } from './hooks';
import { UserFormDialog } from './UserFormDialog';
import { UserRowActions } from './UserRowActions';

const SEARCH_DEBOUNCE_MS = 300;
const STATUSES = ['active', 'inactive'] as const;

/** `/admin/users` — Admin only: list, invite, edit and role, deactivate/reactivate, delete pending invites. */
export function UserList() {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const me = useCurrentUser();
  if (!me) return <SkeletonBlock label={tc('loading')} />;
  if (!canManageUsers(me)) return <PermissionMessage />;
  return <UserListBody meId={me.id} title={t('title')} />;
}

function StatusBadge({ user }: { user: User }) {
  const t = useTranslations('users.status');
  if (!user.isActive) return <Badge tone="red">{t('inactive')}</Badge>;
  if (!user.invitationAccepted) return <Badge tone="amber">{t('pending')}</Badge>;
  return <Badge tone="green">{t('active')}</Badge>;
}

function UserListBody({ meId, title }: { meId: string; title: string }) {
  const t = useTranslations('users');
  const tEnums = useTranslations('enums.role');
  const url = useUrlState();
  const fmt = useFormat();
  const search = url.get('search');
  const role = (ROLES as readonly string[]).includes(url.get('role')) ? (url.get('role') as Role) : undefined;
  const status = (STATUSES as readonly string[]).includes(url.get('status')) ? (url.get('status') as (typeof STATUSES)[number]) : undefined;
  const query = useUsers({ search, role, isActive: status === undefined ? undefined : status === 'active', page: url.page });
  const [inviting, setInviting] = useState(false);

  const [term, setTerm] = useState(search);
  useEffect(() => {
    if (term === search) return;
    const id = setTimeout(() => url.set({ search: term.trim() }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [term, search, url]);

  const filtered = !!(search || role || status);
  const cols = 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_9rem_9rem_7rem_minmax(14rem,auto)]';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{title}</h1>
        <Button onClick={() => setInviting(true)}>
          <MdPersonAdd aria-hidden="true" className="h-5 w-5" />
          {t('invite.open')}
        </Button>
      </div>

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-navy-700 dark:text-white">
          {t('filters.search')}
          <span className="relative">
            <MdSearch aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <Input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('filters.searchPlaceholder')} className="ps-10" />
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 sm:w-48 dark:text-white">
          {t('fields.role')}
          <Select value={role ?? ''} onChange={(e) => url.set({ role: e.target.value })}>
            <option value="">{t('filters.allRoles')}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {tEnums(r)}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy-700 sm:w-48 dark:text-white">
          {t('fields.status')}
          <Select value={status ?? ''} onChange={(e) => url.set({ status: e.target.value })}>
            <option value="">{t('filters.anyStatus')}</option>
            <option value="active">{t('filters.active')}</option>
            <option value="inactive">{t('filters.inactive')}</option>
          </Select>
        </label>
      </Card>

      <Card className="p-0 sm:p-0">
        <QueryState
          query={query}
          isEmpty={(d) => (d.items ?? []).length === 0}
          empty={<EmptyState title={t('list.emptyTitle')} body={filtered ? t('list.emptyFiltered') : t('list.emptyBody')} />}
        >
          {(data) => (
            <>
              <div role="table" aria-label={title} className="w-full">
                <div role="rowgroup" className={`hidden border-b border-gray-100 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-gray-600 md:grid md:gap-4 dark:border-navy-700 dark:text-gray-400 ${cols}`}>
                  <div role="row" className="contents">
                    <span role="columnheader">{t('fields.name')}</span>
                    <span role="columnheader">{t('fields.email')}</span>
                    <span role="columnheader">{t('fields.role')}</span>
                    <span role="columnheader">{t('fields.status')}</span>
                    <span role="columnheader">{t('fields.created')}</span>
                    <span role="columnheader" className="text-end">
                      {t('fields.actions')}
                    </span>
                  </div>
                </div>
                <div role="rowgroup">
                  {(data.items ?? []).map((u) => (
                    <div
                      key={u.id}
                      role="row"
                      className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 border-b border-gray-100 px-5 py-4 last:border-b-0 md:gap-4 dark:border-navy-700 ${cols}`}
                    >
                      <span role="cell" className="min-w-0">
                        <bdi className="block truncate font-medium text-navy-700 dark:text-white">{u.displayName}</bdi>
                        {u.jobTitle && <bdi className="block truncate text-xs text-gray-600 dark:text-gray-400">{u.jobTitle}</bdi>}
                        {u.id === meId && <span className="text-xs text-gray-600 dark:text-gray-400">{t('list.you')}</span>}
                      </span>
                      <span role="cell" className="col-span-2 min-w-0 truncate text-sm text-gray-600 md:col-span-1 dark:text-gray-300" dir="ltr">
                        {u.email}
                      </span>
                      <span role="cell" className="text-sm text-navy-700 dark:text-white">
                        {tEnums(u.role)}
                      </span>
                      <span role="cell">
                        <StatusBadge user={u} />
                      </span>
                      <span role="cell" className="text-sm text-gray-600 dark:text-gray-300">
                        {fmt.date(u.createdAt.slice(0, 10))}
                      </span>
                      <span role="cell" className="col-span-2 md:col-span-1">
                        <UserRowActions user={u} isSelf={u.id === meId} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="px-5 pb-4">
                <Pagination page={url.page} pageSize={USER_PAGE_SIZE} total={data.totalCount} onChange={(page) => url.set({ page })} />
              </div>
            </>
          )}
        </QueryState>
      </Card>
      <UserFormDialog open={inviting} onClose={() => setInviting(false)} mode="invite" />
    </div>
  );
}
