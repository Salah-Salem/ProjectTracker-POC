import { File as NodeFile } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, CURRENT_PASSWORD, PASSWORD_CODE, db, fail, problem } from '../msw/handlers';
import { nav, renderApp } from '../render';
import { Profile } from 'features/profile/Profile';
import { UserMenu } from 'components/shell/UserMenu';

// `/profile`: the signed-in user edits their own details, photo, email, password and email preferences.
const region = (name: string) => screen.getByRole('region', { name });
const mona = () => db().users.find((u) => u.id === 'u-mem')!;
afterEach(() => vi.unstubAllGlobals());

describe('My profile', () => {
  it('is linked from the account menu', async () => {
    const { user } = renderApp(<UserMenu />, { role: 'member' });
    await user.click(await screen.findByRole('button', { name: /Mona Member/ }));
    expect(screen.getByRole('menuitem', { name: 'My profile' })).toHaveAttribute('href', '/profile');
  });

  it('shows the details and saves changes', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    expect(await screen.findByRole('heading', { name: 'My profile', level: 1 })).toBeInTheDocument();
    const details = await screen.findByRole('region', { name: 'Personal details' });
    expect(within(details).getByLabelText('First name')).toHaveValue('Mona');
    expect(within(region('Photo')).getByText('Member')).toBeInTheDocument();

    await user.clear(within(details).getByLabelText('Display name'));
    await user.type(within(details).getByLabelText('Display name'), 'Mona M.');
    await user.type(within(details).getByLabelText(/Job title/), 'Engineer');
    await user.type(within(details).getByLabelText(/Phone number/), '+20 100 000 0000');
    await user.selectOptions(within(details).getByLabelText('Preferred language'), 'ar');
    await user.click(within(details).getByRole('button', { name: 'Save details' }));

    expect(await screen.findByText('Your details were saved.')).toBeInTheDocument();
    expect(mona()).toMatchObject({ displayName: 'Mona M.', jobTitle: 'Engineer', phoneNumber: '+20 100 000 0000', preferredLanguage: 'ar' });
    await waitFor(() => expect(within(region('Photo')).getByText('Mona M.')).toBeInTheDocument());
  });

  it('validates the details before saving and shows service field errors', async () => {
    server.use(fail('put', '/users/me/profile', 400, { errors: { DisplayName: ['Too long.'] } }));
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const details = await screen.findByRole('region', { name: 'Personal details' });
    await user.clear(within(details).getByLabelText('First name'));
    await user.type(within(details).getByLabelText(/Phone number/), 'call me');
    await user.click(within(details).getByRole('button', { name: 'Save details' }));
    expect(within(details).getByLabelText('First name')).toHaveAttribute('aria-invalid', 'true');
    expect(within(details).getByText('This field is required.')).toBeInTheDocument();
    expect(within(details).getByText('Enter a valid phone number.')).toBeInTheDocument();

    await user.type(within(details).getByLabelText('First name'), 'Mona');
    await user.clear(within(details).getByLabelText(/Phone number/));
    await user.click(within(details).getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(within(details).getByLabelText('Display name')).toHaveAttribute('aria-invalid', 'true'));
  });

  it('requests an email change and shows it as waiting for confirmation', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const email = await screen.findByRole('region', { name: 'Sign-in email' });
    const input = within(email).getByLabelText('New email');
    const submit = within(email).getByRole('button', { name: 'Send confirmation link' });

    await user.type(input, 'MEMBER@example.test');
    await user.click(submit);
    expect(await within(email).findByText('This is already your email.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'pm@example.test');
    await user.click(submit);
    expect(await within(email).findByText('This email address is already in use.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'mona@new.test');
    await user.click(submit);
    expect(await screen.findByText('A confirmation link was sent to mona@new.test.')).toBeInTheDocument();
    expect(await within(email).findByRole('status')).toHaveTextContent('Waiting for confirmation of mona@new.test.');
    expect(mona().email).toBe('member@example.test');
  });

  it('changes the password and signs in again with it', async () => {
    let signedInWith: unknown;
    server.use(
      http.post('http://localhost:3000/bff/auth/login', async ({ request }) => {
        signedInWith = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const pw = await screen.findByRole('region', { name: 'Password' });
    await user.type(within(pw).getByLabelText('Current password'), 'wrong');
    await user.type(within(pw).getByLabelText('New password'), 'Better#Pass1');
    await user.type(within(pw).getByLabelText('Confirm new password'), 'Better#Pass1');
    await user.click(within(pw).getByRole('button', { name: 'Send security code' }));
    expect(await within(pw).findByText('The current password is incorrect.')).toBeInTheDocument();
    expect(within(pw).queryByLabelText('Security code')).not.toBeInTheDocument();

    await user.clear(within(pw).getByLabelText('Current password'));
    await user.type(within(pw).getByLabelText('Current password'), CURRENT_PASSWORD);
    await user.click(within(pw).getByRole('button', { name: 'Send security code' }));
    expect(await screen.findByText('A security code was sent to member@example.test.')).toBeInTheDocument();
    expect(within(pw).getByText(/The code expires in [45]:\d\d\./)).toBeInTheDocument();

    // A wrong code keeps you on the code step.
    await user.type(within(pw).getByLabelText('Security code'), '000000');
    await user.click(within(pw).getByRole('button', { name: 'Verify and change password' }));
    expect(await within(pw).findByText('The code is incorrect or has expired. Check the latest email or send a new code.')).toBeInTheDocument();
    expect(signedInWith).toBeUndefined();

    await user.clear(within(pw).getByLabelText('Security code'));
    await user.type(within(pw).getByLabelText('Security code'), PASSWORD_CODE);
    await user.click(within(pw).getByRole('button', { name: 'Verify and change password' }));
    expect(await screen.findByText('Your password was changed.')).toBeInTheDocument();
    expect(signedInWith).toEqual({ email: 'member@example.test', password: 'Better#Pass1' });
    expect(within(pw).getByLabelText('New password')).toHaveValue('');
    expect(within(pw).queryByLabelText('Security code')).not.toBeInTheDocument();
  });

  it('checks the code format and lets you cancel the code step', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const pw = await screen.findByRole('region', { name: 'Password' });
    await user.type(within(pw).getByLabelText('Current password'), CURRENT_PASSWORD);
    await user.type(within(pw).getByLabelText('New password'), 'Better#Pass1');
    await user.type(within(pw).getByLabelText('Confirm new password'), 'Better#Pass1');
    await user.click(within(pw).getByRole('button', { name: 'Send security code' }));
    await user.type(await within(pw).findByLabelText('Security code'), '12a');
    await user.click(within(pw).getByRole('button', { name: 'Verify and change password' }));
    expect(await within(pw).findByText('Enter the 6-digit code from the email.')).toBeInTheDocument();

    await user.click(within(pw).getByRole('button', { name: 'Cancel' }));
    expect(within(pw).queryByLabelText('Security code')).not.toBeInTheDocument();
    expect(within(pw).getByLabelText('Current password')).toBeEnabled();
  });

  it('sends you to sign in when signing in again fails after a password change', async () => {
    server.use(http.post('http://localhost:3000/bff/auth/login', () => new HttpResponse(null, { status: 401 })));
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const pw = await screen.findByRole('region', { name: 'Password' });
    await user.type(within(pw).getByLabelText('Current password'), CURRENT_PASSWORD);
    await user.type(within(pw).getByLabelText('New password'), 'Better#Pass1');
    await user.type(within(pw).getByLabelText('Confirm new password'), 'Different#1');
    await user.click(within(pw).getByRole('button', { name: 'Send security code' }));
    expect(within(pw).getByText("The passwords don't match.")).toBeInTheDocument();

    await user.clear(within(pw).getByLabelText('Confirm new password'));
    await user.type(within(pw).getByLabelText('Confirm new password'), 'Better#Pass1');
    await user.click(within(pw).getByRole('button', { name: 'Send security code' }));
    await user.type(await within(pw).findByLabelText('Security code'), PASSWORD_CODE);
    await user.click(within(pw).getByRole('button', { name: 'Verify and change password' }));
    await waitFor(() => expect(nav.url()).toBe('/sign-in?reason=password-reset'));
  });

  it('uploads and removes the photo', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const photo = await screen.findByRole('region', { name: 'Photo' });
    const input = screen.getByTestId('photo-input');
    expect(within(photo).queryByRole('img')).not.toBeInTheDocument();

    // jsdom's FormData/File can't be read by Node's fetch; use Node's, as a browser would use its own.
    vi.stubGlobal('FormData', (await new Response(new URLSearchParams('a=1')).formData()).constructor);
    fireEvent.change(input, { target: { files: [new NodeFile([new Uint8Array([137, 80, 78, 71])], 'me.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Your photo was updated.')).toBeInTheDocument();
    expect(await within(photo).findByRole('img', { name: 'Photo of Mona Member' })).toHaveAttribute('src', expect.stringMatching(/^data:image\/png;base64,/));
    expect(mona().hasPhoto).toBe(true);

    await user.click(within(photo).getByRole('button', { name: 'Remove photo' }));
    expect(await screen.findByText('Your photo was removed.')).toBeInTheDocument();
    await waitFor(() => expect(within(photo).queryByRole('img')).not.toBeInTheDocument());
    expect(within(photo).getByRole('button', { name: 'Upload photo' })).toBeInTheDocument();
  });

  it('leaves photo validation to the service: every file is sent and its reason is shown', async () => {
    // The service's PhotoRules messages, in the order the files below are picked.
    const reasons = ['Only .png, .jpg, .jpeg or .webp files are accepted.', 'The photo must be 2 MB or smaller.', "The file's content does not match its extension."];
    let uploads = 0;
    server.use(
      http.put(`${BFF}/users/me/photo`, () => problem(400, { title: 'One or more validation errors occurred.', errors: { file: [reasons[uploads++]] } })),
    );
    renderApp(<Profile />, { url: '/profile', role: 'member' });
    const photo = await screen.findByRole('region', { name: 'Photo' });
    const input = screen.getByTestId('photo-input');
    // `accept` only makes the picker open on images; it is not a check.
    expect(input).toHaveAttribute('accept', '.png,.jpg,.jpeg,.webp,image/jpeg,image/png,image/webp');

    vi.stubGlobal('FormData', (await new Response(new URLSearchParams('a=1')).formData()).constructor);
    const pick = (name: string, type: string, bytes = 4) => fireEvent.change(input, { target: { files: [new NodeFile([new Uint8Array(bytes)], name, { type })] } });

    pick('anim.gif', 'image/gif');
    expect(await within(photo).findByText(/Only \.png, \.jpg, \.jpeg or \.webp files are accepted/)).toBeInTheDocument();
    pick('big.png', 'image/png', 2 * 1024 * 1024 + 1);
    expect(await within(photo).findByText(/2 MB or smaller/)).toBeInTheDocument();
    pick('Me.JPEG', 'image/jpeg');
    expect(await within(photo).findByText(/content does not match its extension/)).toBeInTheDocument();
    expect(uploads).toBe(3);
    expect(mona().hasPhoto).toBe(false);
  });

  it('saves email notification preferences', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const prefs = await screen.findByRole('region', { name: 'Email notifications' });
    const save = within(prefs).getByRole('button', { name: 'Save preferences' });
    expect(save).toBeDisabled();
    await user.click(within(prefs).getByRole('checkbox', { name: /Due date reminders/ }));
    await user.click(save);
    expect(await screen.findByText('Your email preferences were saved.')).toBeInTheDocument();
    expect(mona().notificationPreferences).toEqual({ DueDateReminder: false, ProjectMembership: true });
    expect(mona().firstName).toBe('Mona');
  });

  it('is translated in Arabic', async () => {
    renderApp(<Profile />, { url: '/profile', role: 'member', locale: 'ar' });
    expect(await screen.findByRole('heading', { name: 'ملفي الشخصي', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'كلمة المرور' })).toBeInTheDocument();
  });
});
