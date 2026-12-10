'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MdPersonAdd, MdSearch } from 'react-icons/md';
import { ROLES, type Role, type User } from 'lib/api/types';
import { canManageUsers } from 'lib/permissions';
import { useUrlState } from 'lib/url-state';
import { useFormat } from 'lib/use-format';
import { Badge, Button, Card, DataTable, EmptyState, Input, PermissionMessage, QueryState, Select, SkeletonBlock } from 'components/ui';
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
  // <bdi> takes its direction from its own text, so an English name would sit on the left in the Arabic UI:
  // pin the alignment to the page's language instead (right in Arabic, left in English).
  const textAlign = useLocale() === 'ar' ? 'text-right' : 'text-left';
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
            <DataTable
              rows={data.items ?? []}
              dataKey="id"
              label={title}
              pagination={{ page: url.page, pageSize: USER_PAGE_SIZE, total: data.totalCount, onChange: (page) => url.set({ page }) }}
              columns={[
                {
                  id: 'name',
                  header: t('fields.name'),
                  className: 'min-w-44',
                  cell: (u) => (
                    <>
                      <bdi className={`block ${textAlign} font-medium text-navy-700 dark:text-white`}>{u.displayName}</bdi>
                      {u.jobTitle && <bdi className={`block ${textAlign} text-xs text-gray-600 dark:text-gray-400`}>{u.jobTitle}</bdi>}
                      {u.id === meId && <span className="text-xs text-gray-600 dark:text-gray-400">{t('list.you')}</span>}
                    </>
                  ),
                },
                {
                  id: 'email',
                  header: t('fields.email'),
                  className: 'text-gray-600 dark:text-gray-300',
                  cell: (u) => <span dir="ltr">{u.email}</span>,
                },
                { id: 'role', header: t('fields.role'), className: 'w-36 text-navy-700 dark:text-white', cell: (u) => tEnums(u.role) },
                { id: 'status', header: t('fields.status'), className: 'w-36', cell: (u) => <StatusBadge user={u} /> },
                {
                  id: 'created',
                  header: t('fields.created'),
                  className: 'w-28 whitespace-nowrap text-gray-600 dark:text-gray-300',
                  cell: (u) => fmt.date(u.createdAt.slice(0, 10)),
                },
                { id: 'actions', header: t('fields.actions'), align: 'end', cell: (u) => <UserRowActions user={u} isSelf={u.id === meId} /> },
              ]}
            />
          )}
        </QueryState>
      </Card>
      <UserFormDialog open={inviting} onClose={() => setInviting(false)} mode="invite" />
    </div>
  );
}
