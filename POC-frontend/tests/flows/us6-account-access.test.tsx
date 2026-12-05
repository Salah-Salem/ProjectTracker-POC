import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, fail, problem } from '../msw/handlers';
import { nav, renderApp } from '../render';
import { RegisterForm } from 'features/auth/RegisterForm';
import { SetPasswordForm } from 'features/auth/SetPasswordForm';
import { ForgotPasswordForm } from 'features/auth/ForgotPasswordForm';
import { ConfirmEmail } from 'features/auth/ConfirmEmail';

// spec.md US6 AS1–AS6.
const GOOD = 'Str0ng#Pass';

/** Records every request to one endpoint and answers with `respond`. */
function capture(path: string, respond: () => Response = () => new HttpResponse(null, { status: 204 })) {
  const bodies: unknown[] = [];
  server.use(
    http.post(`${BFF}${path}`, async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

async function fillRegister(user: ReturnType<typeof renderApp>['user'], email = 'new@example.test') {
  await user.type(screen.getByLabelText('First name'), 'Nour');
  await user.type(screen.getByLabelText('Last name'), 'Hassan');
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('US6 — register', () => {
  it('shows the same confirmation for a new address and a duplicate', async () => {
    const bodies = capture('/auth/register', () => new HttpResponse(null, { status: 202 }));
    const first = renderApp(<RegisterForm />, { url: '/register' });
    await fillRegister(first.user);
    const done = await screen.findByRole('status');
    const text = done.textContent;
    expect(text).toContain('Check your email');
    expect(bodies).toEqual([{ firstName: 'Nour', lastName: 'Hassan', email: 'new@example.test' }]);
    first.unmount();

    server.use(fail('post', '/auth/register', 409, { detail: 'Email already registered' }));
    const second = renderApp(<RegisterForm />, { url: '/register' });
    await fillRegister(second.user, 'taken@example.test');
    expect((await screen.findByRole('status')).textContent).toBe(text);
    expect(screen.queryByText(/already/i)).not.toBeInTheDocument();
  });

  it('blocks invalid input and shows a service 400 on the field', async () => {
    const bodies = capture('/auth/register');
    const { user } = renderApp(<RegisterForm />, { url: '/register' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findAllByText('This field is required.')).toHaveLength(3);
    expect(bodies).toHaveLength(0);

    server.use(fail('post', '/auth/register', 400, { errors: { Email: ['Email is not allowed.'] } }));
    await fillRegister(user, 'x@example.test');
    expect(await screen.findByText("This value isn't valid.")).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('First name')).toHaveValue('Nour');
  });
});

describe.each([
  ['activate', '/auth/activate', 'Activate account', 'activated'],
  ['reset', '/auth/reset-password', 'Change password', 'password-reset'],
] as const)('US6 — set password (%s)', (mode, path, submit, reason) => {
  it('shows invalid-link without calling the service when email or token is missing', async () => {
    const bodies = capture(path);
    renderApp(<SetPasswordForm mode={mode} email="a@example.test" token={null} />, { url: `/${mode}` });
    expect(screen.getByRole('alert')).toHaveTextContent("This link can't be used");
    expect(screen.queryByRole('button', { name: submit })).not.toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it('checks the rules and the confirmation, then redirects to sign-in', async () => {
    const bodies = capture(path);
    const { user } = renderApp(<SetPasswordForm mode={mode} email="a@example.test" token="tok+/=" />, { url: `/${mode}?email=a@example.test&token=tok` });
    expect(screen.getByText('a@example.test')).toBeInTheDocument();

    await user.type(screen.getByLabelText('New password'), 'short');
    expect(screen.getByText('At least 8 characters').parentElement).toHaveTextContent('(missing)');
    expect(screen.getByText('A lowercase letter').parentElement).toHaveTextContent('(done)');
    await user.type(screen.getByLabelText('Confirm the password'), 'short');
    await user.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByText("The password doesn't meet all the rules below.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText('New password'));
    await user.type(screen.getByLabelText('New password'), GOOD);
    await user.clear(screen.getByLabelText('Confirm the password'));
    await user.type(screen.getByLabelText('Confirm the password'), `${GOOD}x`);
    await user.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByText("The passwords don't match.")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await user.clear(screen.getByLabelText('Confirm the password'));
    await user.type(screen.getByLabelText('Confirm the password'), GOOD);
    await user.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(nav.url()).toBe(`/sign-in?reason=${reason}`));
    expect(bodies).toEqual([{ email: 'a@example.test', token: 'tok+/=', newPassword: GOOD }]);
  });

  it('shows the next step for an invalid or expired token', async () => {
    server.use(fail('post', path, 400, { errors: { token: ['The link is invalid or has expired.'] } }));
    const { user } = renderApp(<SetPasswordForm mode={mode} email="a@example.test" token="old" />);
    await user.type(screen.getByLabelText('New password'), GOOD);
    await user.type(screen.getByLabelText('Confirm the password'), GOOD);
    await user.click(screen.getByRole('button', { name: submit }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("This link can't be used");
    const next = mode === 'reset' ? 'Get a new reset link' : 'Back to sign in';
    expect(screen.getByRole('link', { name: next })).toHaveAttribute('href', mode === 'reset' ? '/forgot-password' : '/sign-in');
  });

  it('shows a service password rejection on the password field', async () => {
    server.use(fail('post', path, 400, { errors: { newPassword: ['Passwords must have at least one non alphanumeric character.'] } }));
    const { user } = renderApp(<SetPasswordForm mode={mode} email="a@example.test" token="t" />);
    await user.type(screen.getByLabelText('New password'), GOOD);
    await user.type(screen.getByLabelText('Confirm the password'), GOOD);
    await user.click(screen.getByRole('button', { name: submit }));
    expect(await screen.findByText("This password doesn't meet the rules.")).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('US6 — forgot password', () => {
  async function submit(user: ReturnType<typeof renderApp>['user'], email: string) {
    await user.type(screen.getByLabelText('Email'), email);
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
  }

  it('shows the same message for any email', async () => {
    const bodies = capture('/auth/forgot-password', () => new HttpResponse(null, { status: 202 }));
    const a = renderApp(<ForgotPasswordForm />);
    await submit(a.user, 'known@example.test');
    const text = (await screen.findByRole('status')).textContent;
    a.unmount();
    const b = renderApp(<ForgotPasswordForm />);
    await submit(b.user, 'unknown@example.test');
    expect((await screen.findByRole('status')).textContent).toBe(text);
    expect(bodies).toEqual([{ email: 'known@example.test' }, { email: 'unknown@example.test' }]);
  });

  it('handles rate limiting', async () => {
    server.use(http.post(`${BFF}/auth/forgot-password`, () => problem(429, { headers: { 'Retry-After': '60' } })));
    const { user } = renderApp(<ForgotPasswordForm />);
    await submit(user, 'a@example.test');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('a@example.test');
  });
});

describe('US6 — confirm email', () => {
  it('confirms once and shows success', async () => {
    const bodies = capture('/auth/confirm-email');
    renderApp(<ConfirmEmail userId="u1" email="new@example.test" token="t" />);
    expect(await screen.findByText('Email address confirmed')).toBeInTheDocument();
    expect(bodies).toEqual([{ userId: 'u1', email: 'new@example.test', token: 't' }]);
  });

  it('shows invalid-link for a bad token or missing parameters', async () => {
    server.use(fail('post', '/auth/confirm-email', 400, { errors: { token: ['The link is invalid or has expired.'] } }));
    const { unmount } = renderApp(<ConfirmEmail userId="u1" email="new@example.test" token="bad" />);
    expect(await screen.findByRole('alert')).toHaveTextContent("This link can't be used");
    unmount();

    const bodies = capture('/auth/confirm-email');
    renderApp(<ConfirmEmail userId={null} email="new@example.test" token="t" />);
    expect(screen.getByRole('alert')).toHaveTextContent("This link can't be used");
    expect(bodies).toHaveLength(0);
  });
});

describe('US6 — Arabic', () => {
  it('translates the password rules', async () => {
    renderApp(<SetPasswordForm mode="activate" email="a@example.test" token="t" />, { locale: 'ar' });
    expect(screen.getByRole('heading', { name: 'تفعيل حسابك' })).toBeInTheDocument();
    expect(screen.getByText('8 أحرف على الأقل')).toBeInTheDocument();
  });
});
