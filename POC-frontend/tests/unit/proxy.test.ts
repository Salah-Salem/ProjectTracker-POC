// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { getRedirectUrl, unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { config, proxy } from 'proxy';

// research R3 — an optimistic redirect only; the BFF and the service decide access.
const APP = 'http://localhost:3000';
const req = (path: string, cookies?: string) =>
  new NextRequest(`${APP}${path}`, { headers: cookies ? { cookie: cookies } : {} });

describe('proxy', () => {
  it('sends a protected path without a session to sign-in, keeping path and query', () => {
    const res = proxy(req('/projects/2?tab=tasks&status=New'));
    const url = new URL(getRedirectUrl(res)!);
    expect(url.pathname).toBe('/sign-in');
    expect(url.searchParams.get('next')).toBe('/projects/2?tab=tasks&status=New');
  });

  it('lets a protected path through when pt_rt is present', () => {
    expect(getRedirectUrl(proxy(req('/dashboard', 'pt_rt=x')))).toBeNull();
  });

  it.each(['/sign-in', '/register'])('sends a signed-in visitor from %s to the dashboard', (path) => {
    expect(new URL(getRedirectUrl(proxy(req(path, 'pt_rt=x')))!).pathname).toBe('/dashboard');
  });

  it('follows a safe next from /sign-in when already signed in', () => {
    expect(new URL(getRedirectUrl(proxy(req('/sign-in?next=%2Ftasks%2F3', 'pt_rt=x')))!).pathname).toBe('/tasks/3');
    expect(new URL(getRedirectUrl(proxy(req('/sign-in?next=%2F%2Fevil.test', 'pt_rt=x')))!).toString()).toBe(`${APP}/dashboard`);
  });

  it.each(['/sign-in', '/register', '/activate?email=a&token=b', '/forgot-password', '/reset-password', '/confirm-email'])(
    'leaves the public page %s alone without a session',
    (path) => {
      expect(getRedirectUrl(proxy(req(path)))).toBeNull();
    },
  );

  it.each([
    ['/dashboard', true],
    ['/projects/1', true],
    ['/sign-in', true],
    ['/_next/static/chunk.js', false],
    ['/_next/image', false],
    ['/bff/api/auth/me', false],
    ['/fonts/dm-sans/DMSans-Regular.ttf', false],
    ['/icon.svg', false],
    ['/manifest.json', false],
  ])('matcher: %s → %s', (url, expected) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(expected);
  });
});
