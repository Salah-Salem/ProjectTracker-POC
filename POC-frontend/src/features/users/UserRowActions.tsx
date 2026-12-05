'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from 'lib/api/client';
import type { User } from 'lib/api/types';
import { errorMessageKey } from 'lib/forms';
import { Button, ConfirmDialog, useToast } from 'components/ui';
import { useDeleteUser, useResendInvitation, useSetUserActive } from './hooks';
import { UserFormDialog } from './UserFormDialog';

type Confirm = 'deactivate' | 'reactivate' | 'delete' | null;

/**
 * Per-user actions. Delete is offered only for an invitation nobody accepted (the service refuses
 * anything else); everyone else is deactivated, which keeps their history. An Admin cannot
 * deactivate themself or change their own role here.
 */
export function UserRowActions({ user, isSelf }: { user: User; isSelf: boolean }) {
  const t = useTranslations('users');
  const tc = useTranslations('common');
  const toast = useToast();
  const setActive = useSetUserActive(user.id);
  const resend = useResendInvitation(user.id);
  const remove = useDeleteUser(user.id);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const pending = !user.invitationAccepted;

  const fail = (err: unknown, conflictKey: string) => {
    setConfirm(null);
    if (err instanceof ApiError && err.kind === 'Conflict') toast.error(conflictKey);
    else toast.error(errorMessageKey(err) ?? 'errors.unavailable');
  };

  const run = () => {
    if (confirm === 'delete') {
      remove.mutate(undefined, { onSuccess: () => toast.success('users.delete.done', { email: user.email }), onError: (e) => fail(e, 'users.errors.cannotDelete') });
    } else if (confirm) {
      const active = confirm === 'reactivate';
      setActive.mutate(active, {
        onSuccess: () => {
          setConfirm(null);
          toast.success(active ? 'users.status.reactivated' : 'users.status.deactivated', { name: user.displayName });
        },
        onError: (e) => fail(e, 'users.errors.lastAdmin'),
      });
    }
  };

  return (
    <span className="flex flex-wrap justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label={`${tc('edit')}: ${user.displayName}`}>
        {tc('edit')}
      </Button>
      {pending && user.isActive && (
        <Button
          variant="ghost"
          size="sm"
          loading={resend.isPending}
          aria-label={`${t('actions.resend')}: ${user.displayName}`}
          onClick={() =>
            resend.mutate(undefined, {
              onSuccess: () => toast.success('users.invite.resent', { email: user.email }),
              onError: (e) => fail(e, 'users.errors.alreadyAccepted'),
            })
          }
        >
          {t('actions.resend')}
        </Button>
      )}
      {!isSelf &&
        (user.isActive ? (
          <Button variant="ghost" size="sm" onClick={() => setConfirm('deactivate')} aria-label={`${t('actions.deactivate')}: ${user.displayName}`}>
            {t('actions.deactivate')}
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setConfirm('reactivate')} aria-label={`${t('actions.reactivate')}: ${user.displayName}`}>
            {t('actions.reactivate')}
          </Button>
        ))}
      {pending && !isSelf && (
        <Button variant="ghost" size="sm" onClick={() => setConfirm('delete')} aria-label={`${tc('delete')}: ${user.displayName}`} className="text-red-700 dark:text-red-300">
          {tc('delete')}
        </Button>
      )}

      <UserFormDialog open={editing} onClose={() => setEditing(false)} mode="edit" user={user} isSelf={isSelf} />
      <ConfirmDialog
        open={confirm !== null}
        danger={confirm !== 'reactivate'}
        busy={setActive.isPending || remove.isPending}
        title={confirm ? t(`confirm.${confirm}.title`, { name: user.displayName }) : ''}
        body={confirm ? t(`confirm.${confirm}.body`, { email: user.email }) : ''}
        confirmLabel={confirm ? t(`confirm.${confirm}.confirm`) : ''}
        onConfirm={run}
        onCancel={() => setConfirm(null)}
      />
    </span>
  );
}
