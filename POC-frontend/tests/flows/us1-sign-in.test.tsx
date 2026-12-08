import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useQuery } from '@tanstack/react-query';
import { server } from '../msw/server';
import { sessionEnded } from '../msw/handlers';
import { renderApp, nav } from '../render';
import { SignInForm } from 'features/auth/SignInForm';
import { UserMenu } from 'components/shell/UserMenu';
import { api, unwrap } from 'lib/api/client';

// spec.md US1 AS1–AS7.
const LOGIN = 'http://localhost:3000/bff/auth/login';
const LOGOUT = 'http://localhost:3000/bff/auth/logout';
const problem = (status: number, title: string) =>
  HttpResponse.json({ title, status }, { status, headers: { 'content-type': 'application/problem+json' } });

async function fillAndSubmit(user: ReturnType<typeof renderApp>['user'], email = 'admin@example.test', password = 'Secret#123') {
  await user.type(screen.getByLabelText(/email/i), email);
  await user.type(screen.getByLabelText(/^password/i), password);
  await user.click(screen.getByRole('button', { name: /sign in/i }));
}

describe('US1 — sign in', () => {
  it('shows and hides the password with the eye button', async () => {
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    const input = screen.getByLabelText(/^password/i);
    await user.type(input, 'Secret#123');
    expect(input).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveValue('Secret#123');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
    expect(nav.url()).toBe('/sign-in'); // the toggle never submits the form
  });

  it('signs in and returns to the requested page', async () => {
    let body: unknown;
    server.use(
      http.post(LOGIN, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderApp(<SignInForm next="/tasks/3?tab=comments" />, { url: '/sign-in?next=%2Ftasks%2F3%3Ftab%3Dcomments' });
    await fillAndSubmit(user);
    await waitFor(() => expect(nav.url()).toBe('/tasks/3?tab=comments'));
    expect(body).toEqual({ email: 'admin@example.test', password: 'Secret#123' });
  });

  it('goes to the dashboard without next, and ignores an unsafe next', async () => {
    const { user, unmount } = renderApp(<SignInForm />, { url: '/sign-in' });
    await fillAndSubmit(user);
    await waitFor(() => expect(nav.url()).toBe('/dashboard'));
    unmount();

    const second = renderApp(<SignInForm next="//evil.test/x" />, { url: '/sign-in' });
    await fillAndSubmit(second.user);
    await waitFor(() => expect(nav.url()).toBe('/dashboard'));
  });

  it('shows the same generic message for any 401', async () => {
    server.use(http.post(LOGIN, () => problem(401, 'Invalid credentials')));
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    await fillAndSubmit(user, 'nobody@example.test', 'wrong');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The email or password is incorrect, or the account is not active.');
    expect(nav.url()).toBe('/sign-in');
  });

  it('shows "too many attempts" for 429', async () => {
    server.use(http.post(LOGIN, () => problem(429, 'Too Many Requests')));
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    await fillAndSubmit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i);
  });

  it('validates the fields before calling the service', async () => {
    let called = false;
    server.use(
      http.post(LOGIN, () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findAllByText('This field is required.')).toHaveLength(2);
    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('disables submit while the request is pending', async () => {
    let release!: () => void;
    server.use(http.post(LOGIN, () => new Promise<Response>((r) => (release = () => r(new HttpResponse(null, { status: 204 }))))));
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    await fillAndSubmit(user);
    await waitFor(() => expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled());
    release();
    await waitFor(() => expect(nav.url()).toBe('/dashboard'));
  });

  it.each([
    ['session-ended', 'Your session has ended. Please sign in again.'],
    ['activated', 'Your account is active. You can sign in now.'],
    ['password-reset', 'Your password has been changed. Sign in with the new password.'],
  ] as const)('shows the %s banner', (reason, text) => {
    renderApp(<SignInForm reason={reason} />, { url: `/sign-in?reason=${reason}` });
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('links to create account and forgot password', () => {
    renderApp(<SignInForm />, { url: '/sign-in' });
    expect(screen.getByRole('link', { name: /create an account/i })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: /forgot your password/i })).toHaveAttribute('href', '/forgot-password');
  });
});

describe('US1 — session and user menu', () => {
  function Probe() {
    const q = useQuery({ queryKey: ['projects', {}], queryFn: () => unwrap(api.GET('/api/projects')) });
    return <p>{q.isError ? 'failed' : 'loading'}</p>;
  }

  it('redirects once to sign-in with reason=session-ended when the session ends mid-query', async () => {
    server.use(sessionEnded('get', '/projects'));
    renderApp(<Probe />, { url: '/projects?status=Active' });
    await waitFor(() => expect(nav.url()).toBe('/sign-in?next=%2Fprojects%3Fstatus%3DActive&reason=session-ended'));
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it('shows the display name and role, and signs out through the BFF', async () => {
    let loggedOut = false;
    server.use(
      http.post(LOGOUT, () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderApp(<UserMenu />, { role: 'pm', url: '/dashboard' });
    const trigger = await screen.findByRole('button', { name: /paul manager/i });
    expect(trigger).toHaveTextContent('Project manager');
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: /sign out/i }));
    await waitFor(() => expect(nav.url()).toBe('/sign-in'));
    expect(loggedOut).toBe(true);
  });

  it('closes the user menu with Escape', async () => {
    const { user } = renderApp(<UserMenu />, { url: '/dashboard' });
    await user.click(await screen.findByRole('button', { name: /ada admin/i }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('US1 — Arabic', () => {
  it('shows the generic error, banners and role label in Arabic, right-to-left', async () => {
    server.use(http.post(LOGIN, () => problem(401, 'Invalid credentials')));
    const { user, unmount } = renderApp(<SignInForm reason="session-ended" />, { locale: 'ar', url: '/sign-in' });
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(screen.getByRole('status')).toHaveTextContent('انتهت جلستك. يُرجى تسجيل الدخول مرة أخرى.');
    await user.type(screen.getByLabelText('البريد الإلكتروني'), 'a@example.test');
    await user.type(screen.getByLabelText('كلمة المرور'), 'x');
    await user.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('البريد الإلكتروني أو كلمة المرور غير صحيحة، أو أن الحساب غير مفعّل.');
    unmount();

    renderApp(<UserMenu />, { role: 'tl', locale: 'ar', url: '/dashboard' });
    const trigger = await screen.findByRole('button', { name: /tara leader/i });
    expect(within(trigger).getByText('قائد فريق')).toBeInTheDocument();
  });
});

