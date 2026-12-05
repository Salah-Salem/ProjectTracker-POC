// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as login } from 'app/bff/auth/login/route';
import { POST as logout } from 'app/bff/auth/logout/route';

// contracts/bff.md — `POST /bff/auth/login`, `POST /bff/auth/logout`; data-model.md §1.
const APP = 'http://localhost:3000';
const API = 'http://api.test:5112';

type Call = { url: string; method: string; headers: Headers; body: string | null };
let calls: Call[];
let upstream: (c: Call) => Response;

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const c: Call = { url: String(input), method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: (init?.body as string) ?? null };
      calls.push(c);
      return upstream(c);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const problem = (status: number, title: string) =>
  new Response(JSON.stringify({ title, status }), { status, headers: { 'content-type': 'application/problem+json' } });

function post(path: string, body?: unknown, extra: { cookies?: string; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ 'X-PT-Client': 'web', Origin: APP, 'content-type': 'application/json', ...extra.headers });
  if (extra.cookies) headers.set('cookie', extra.cookies);
  return new NextRequest(`${APP}${path}`, { method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

describe('POST /bff/auth/login', () => {
  it('sets HttpOnly session cookies with the documented attributes and returns 204 with no body', async () => {
    upstream = () => json({ tokenType: 'Bearer', accessToken: 'AT', expiresIn: 900, refreshToken: 'RT' });
    const res = await login(post('/bff/auth/login', { email: 'a@b.test', password: 'pw' }));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(calls[0].url).toBe(`${API}/api/auth/login`);
    expect(JSON.parse(calls[0].body!)).toEqual({ email: 'a@b.test', password: 'pw' });
    expect(calls[0].headers.get('authorization')).toBeNull();

    const cookies = res.headers.getSetCookie();
    const at = cookies.find((c) => c.startsWith('pt_at='))!;
    const rt = cookies.find((c) => c.startsWith('pt_rt='))!;
    expect(at).toMatch(/^pt_at=AT;/);
    expect(at).toMatch(/Max-Age=870/);
    expect(rt).toMatch(/^pt_rt=RT;/);
    expect(rt).toMatch(/Max-Age=604800/);
    for (const c of [at, rt]) {
      expect(c).toMatch(/HttpOnly/i);
      expect(c).toMatch(/SameSite=lax/i);
      expect(c).toMatch(/Path=\//);
    }
  });

  it.each([
    [401, 'Unauthorized'],
    [429, 'Too Many Requests'],
  ])('passes %i through as problem+json without cookies', async (status, title) => {
    upstream = () => problem(status, title);
    const res = await login(post('/bff/auth/login', { email: 'a@b.test', password: 'bad' }));
    expect(res.status).toBe(status);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect((await res.json()).title).toBe(title);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('returns 502 problem+json when the service is unreachable', async () => {
    upstream = () => {
      throw new TypeError('fetch failed');
    };
    const res = await login(post('/bff/auth/login', { email: 'a@b.test', password: 'pw' }));
    expect(res.status).toBe(502);
    expect((await res.json()).title).toBe('Service unavailable');
  });

  it('enforces the client header and the Origin check', async () => {
    upstream = () => json({});
    expect((await login(post('/bff/auth/login', {}, { headers: { 'X-PT-Client': 'other' } }))).status).toBe(403);
    expect((await login(post('/bff/auth/login', {}, { headers: { Origin: 'http://evil.test' } }))).status).toBe(403);
    expect(calls).toHaveLength(0);
  });
});

describe('POST /bff/auth/logout', () => {
  it('calls the service logout with the access token and clears both cookies', async () => {
    upstream = () => new Response(null, { status: 204 });
    const res = await logout(post('/bff/auth/logout', undefined, { cookies: 'pt_at=AT; pt_rt=RT' }));
    expect(res.status).toBe(204);
    expect(calls[0].url).toBe(`${API}/api/auth/logout`);
    expect(calls[0].headers.get('authorization')).toBe('Bearer AT');
    const cookies = res.headers.getSetCookie().join('\n');
    expect(cookies).toMatch(/pt_at=;.*Max-Age=0/i);
    expect(cookies).toMatch(/pt_rt=;.*Max-Age=0/i);
  });

  it('always answers 204 and clears cookies, even when the service fails or there is no session', async () => {
    upstream = () => {
      throw new TypeError('fetch failed');
    };
    const res = await logout(post('/bff/auth/logout', undefined, { cookies: 'pt_at=AT; pt_rt=RT' }));
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie().join('\n')).toMatch(/pt_rt=;.*Max-Age=0/i);

    calls = [];
    const res2 = await logout(post('/bff/auth/logout'));
    expect(res2.status).toBe(204);
    expect(calls).toHaveLength(0);
  });
});
