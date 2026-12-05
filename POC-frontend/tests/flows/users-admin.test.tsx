import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db, fail } from '../msw/handlers';
import { nav, renderApp } from '../render';
import { UserList } from 'features/users/UserList';
import { NavLinks } from 'components/shell/NavLinks';

// Admin user management: list, invite, edit + role, deactivate/reactivate, delete pending invites.
const row = async (name: string) => (await screen.findByText(name)).closest('[role="row"]') as HTMLElement;

describe('Users (Admin)', () => {
  it('lists users with role and status, and only Admins see the page and its nav entry', async () => {
    const admin = renderApp(<UserList />, { url: '/admin/users' });
    expect(await screen.findByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument();
    expect(within(await row('Penny Pending')).getByText('Invitation pending')).toBeInTheDocument();
    expect(within(await row('Omar Other')).getByText('Deactivated')).toBeInTheDocument();
    expect(within(await row('Paul Manager')).getByText('Project manager')).toBeInTheDocument();
    expect(within(await row('Ada Admin')).getByText('(you)')).toBeInTheDocument();
    admin.unmount();

    const pm = renderApp(<UserList />, { url: '/admin/users', role: 'pm' });
    expect(await screen.findByText(/don't have access|permission/i)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    pm.unmount();

    const pmNav = renderApp(<NavLinks />, { role: 'pm' });
    await screen.findByRole('link', { name: 'Projects' });
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    pmNav.unmount();
    renderApp(<NavLinks />);
    expect(await screen.findByRole('link', { name: 'Users' })).toHaveAttribute('href', '/admin/users');
  });

  it('filters by search, role and status through the URL', async () => {
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    await row('Penny Pending');
    await user.selectOptions(screen.getByLabelText('Role'), 'Member');
    await waitFor(() => expect(nav.url()).toBe('/admin/users?role=Member'));
    await waitFor(() => expect(screen.queryByText('Paul Manager')).not.toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Status'), 'inactive');
    await waitFor(() => expect(screen.queryByText('Penny Pending')).not.toBeInTheDocument());
    expect(screen.getByText('Omar Other')).toBeInTheDocument();
  });

  it('invites a user and shows them as pending; a duplicate email is shown on the field', async () => {
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    await row('Ada Admin');
    await user.click(screen.getByRole('button', { name: 'Invite user' }));
    let dialog = screen.getByRole('dialog', { name: 'Invite a user' });
    await user.type(within(dialog).getByLabelText('Email'), 'pm@example.test');
    await user.type(within(dialog).getByLabelText('First name'), 'Dup');
    await user.type(within(dialog).getByLabelText('Last name'), 'User');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText('A user with this email already exists.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');

    await user.clear(within(dialog).getByLabelText('Email'));
    await user.type(within(dialog).getByLabelText('Email'), 'new.lead@example.test');
    await user.selectOptions(within(dialog).getByLabelText('Role'), 'TeamLeader');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('Invitation sent to new.lead@example.test.')).toBeInTheDocument();
    dialog = screen.queryByRole('dialog') as HTMLElement;
    expect(dialog).toBeNull();
    const created = await row('Dup User');
    expect(within(created).getByText('Team leader')).toBeInTheDocument();
    expect(within(created).getByText('Invitation pending')).toBeInTheDocument();
    expect(db().users.find((u) => u.email === 'new.lead@example.test')?.role).toBe('TeamLeader');
  });

  it('changes a role, but not your own', async () => {
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    await user.click(within(await row('Mona Member')).getByRole('button', { name: 'Edit: Mona Member' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit user' });
    await user.selectOptions(within(dialog).getByLabelText('Role'), 'ProjectManager');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Mona Member was updated.')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByText('Mona Member').closest('[role="row"]') as HTMLElement).getByText('Project manager')).toBeInTheDocument());

    await user.click(within(await row('Ada Admin')).getByRole('button', { name: 'Edit: Ada Admin' }));
    const own = screen.getByRole('dialog', { name: 'Edit user' });
    expect(within(own).getByLabelText('Role')).toBeDisabled();
    expect(within(own).getByText("You can't change your own role.")).toBeInTheDocument();
  });

  it('deactivates and reactivates after confirmation; you cannot deactivate yourself', async () => {
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    expect(within(await row('Ada Admin')).queryByRole('button', { name: /deactivate/i })).not.toBeInTheDocument();

    await user.click(within(await row('Tara Leader')).getByRole('button', { name: 'Deactivate: Tara Leader' }));
    const confirm = screen.getByRole('dialog', { name: 'Deactivate Tara Leader?' });
    expect(confirm).toHaveTextContent('tl@example.test');
    await user.click(within(confirm).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Tara Leader was deactivated and can no longer sign in.')).toBeInTheDocument();
    expect(db().users.find((u) => u.id === 'u-tl')?.isActive).toBe(false);

    await user.click(within(await row('Omar Other')).getByRole('button', { name: 'Reactivate: Omar Other' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Reactivate Omar Other?' })).getByRole('button', { name: 'Reactivate' }));
    expect(await screen.findByText('Omar Other was reactivated.')).toBeInTheDocument();
  });

  it('explains the last-Admin rule when the service refuses', async () => {
    server.use(fail('patch', '/users/u-pm/status', 409, { detail: 'The last active Admin cannot be deactivated.' }));
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    await user.click(within(await row('Paul Manager')).getByRole('button', { name: 'Deactivate: Paul Manager' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText("The last active Admin can't be deactivated or given another role.")).toBeInTheDocument();
  });

  it('offers Delete and Resend only for pending invitations, and deletes after confirmation', async () => {
    let resent = false;
    server.use(
      http.post(`${BFF}/users/u-pending/invitation`, () => {
        resent = true;
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    const accepted = await row('Mona Member');
    expect(within(accepted).queryByRole('button', { name: /^delete/i })).not.toBeInTheDocument();
    expect(within(accepted).queryByRole('button', { name: /resend/i })).not.toBeInTheDocument();

    const pending = await row('Penny Pending');
    await user.click(within(pending).getByRole('button', { name: 'Resend invitation: Penny Pending' }));
    expect(await screen.findByText('A new invitation was sent to pending@example.test.')).toBeInTheDocument();
    expect(resent).toBe(true);

    await user.click(within(pending).getByRole('button', { name: 'Delete: Penny Pending' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete Penny Pending?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete user' }));
    expect(await screen.findByText('The invitation for pending@example.test was deleted.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Penny Pending')).not.toBeInTheDocument());
  });

  it('says to deactivate instead when a pending user is already in use', async () => {
    server.use(fail('delete', '/users/u-pending', 409, { detail: 'Deactivate this user instead.' }));
    const { user } = renderApp(<UserList />, { url: '/admin/users' });
    await user.click(within(await row('Penny Pending')).getByRole('button', { name: 'Delete: Penny Pending' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete user' }));
    expect(await screen.findByText(/can't be deleted\. Deactivate them instead\./)).toBeInTheDocument();
    expect(screen.getByText('Penny Pending')).toBeInTheDocument();
  });

  it('is translated in Arabic', async () => {
    renderApp(<UserList />, { url: '/admin/users', locale: 'ar' });
    expect(await screen.findByRole('heading', { name: 'المستخدمون', level: 1 })).toBeInTheDocument();
    expect(within(await row('Penny Pending')).getByText('الدعوة معلّقة')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'دعوة مستخدم' })).toBeInTheDocument();
  });
});
