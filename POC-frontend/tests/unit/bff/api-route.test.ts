// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE, GET, POST, PUT } from 'app/bff/api/[...path]/route';

// contracts/bff.md — `/bff/api/{...path}` forwarding, refresh and error rules.
const APP = 'http://localhost:3000';
const API = 'http://api.test:5112';

type Call = { url: string; method: string; headers: Headers; body: string | null };
let calls: Call[];
let upstream: (call: Call) => Response | Promise<Response>;

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = {
        url: String(input),
        method: init?.method ?? 'GET',
        headers: new Headers(init?.headers),
        body: (init?.body as string | undefined) ?? null,
      };
      calls.push(call);
      return upstream(call);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function req(
  path: string,
  init: { method?: string; cookies?: Record<string, string>; headers?: Record<string, string>; body?: string } = {},
) {
  const headers = new Headers({ 'X-PT-Client': 'web', ...init.headers });
  if (init.cookies) {
    headers.set('cookie', Object.entries(init.cookies).map(([k, v]) => `${k}=${v}`).join('; '));
  }
  if (init.method && init.method !== 'GET' && !('Origin' in (init.headers ?? {}))) headers.set('Origin', APP);
  return new NextRequest(`${APP}/bff/api/${path}`, { method: init.method ?? 'GET', headers, body: init.body });
}
const ctx = (path: string) => ({ params: Promise.resolve({ path: path.split('?')[0].split('/') }) });
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const tokens = (n: number) => ({ tokenType: 'Bearer', accessToken: `at${n}`, expiresIn: 900, refreshToken: `rt${n}` });
const setCookies = (res: Response) => res.headers.getSetCookie();

describe('forwarding', () => {
  it('forwards method, query, JSON body and the bearer token — and nothing else', async () => {
    upstream = () => json({ id: 1 }, 201, { location: `${API}/api/projects/1` });
    const res = await POST(
      req('projects?x=1', {
        method: 'POST',
        cookies: { pt_at: 'at0', pt_rt: 'rt0', other: 'secret' },
        headers: { 'content-type': 'application/json', authorization: 'Bearer injected', 'x-forwarded-for': '1.2.3.4' },
        body: '{"name":"Web"}',
      }),
      ctx('projects'),
    );
    expect(res.status).toBe(201);
    expect(calls).toHaveLength(1);
    const [c] = calls;
    expect(c.url).toBe(`${API}/api/projects?x=1`);
    expect(c.method).toBe('POST');
    expect(c.body).toBe('{"name":"Web"}');
    expect(c.headers.get('authorization')).toBe('Bearer at0');
    expect(c.headers.get('cookie')).toBeNull();
    expect(c.headers.get('x-forwarded-for')).toBeNull();
    expect([...c.headers.keys()].sort()).toEqual(['accept', 'accept-language', 'authorization', 'content-type']);
    expect(c.headers.get('accept-language')).toBe('en');
  });

  it("sends the site's language (cookie first, then the browser's) as Accept-Language", async () => {
    upstream = () => json({});
    await GET(req('projects', { cookies: { pt_at: 'a', pt_rt: 'r', pt_locale: 'ar' }, headers: { 'accept-language': 'en-US,en;q=0.9' } }), ctx('projects'));
    await GET(req('projects', { cookies: { pt_at: 'a', pt_rt: 'r' }, headers: { 'accept-language': 'fr;q=1, ar-EG;q=0.8' } }), ctx('projects'));
    expect(calls.map((c) => c.headers.get('accept-language'))).toEqual(['ar', 'ar']);
  });

  it('rewrites the Location header from /api to /bff/api', async () => {
    upstream = () => json({}, 201, { location: `${API}/api/tasks/7` });
    const res = await POST(
      req('projects/1/tasks', { method: 'POST', cookies: { pt_at: 'a', pt_rt: 'r' }, body: '{}', headers: { 'content-type': 'application/json' } }),
      ctx('projects/1/tasks'),
    );
    expect(res.headers.get('location')).toBe('/bff/api/tasks/7');
  });

  it('passes status, content type and body through, including 204', async () => {
    upstream = () => new Response(null, { status: 204 });
    const res = await DELETE(req('comments/3', { method: 'DELETE', cookies: { pt_at: 'a', pt_rt: 'r' } }), ctx('comments/3'));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');

    upstream = () =>
      new Response(JSON.stringify({ title: 'Conflict', status: 409 }), {
        status: 409,
        headers: { 'content-type': 'application/problem+json' },
      });
    const res2 = await GET(req('tasks/1', { cookies: { pt_at: 'a', pt_rt: 'r' } }), ctx('tasks/1'));
    expect(res2.status).toBe(409);
    expect(res2.headers.get('content-type')).toBe('application/problem+json');
    expect(await res2.json()).toEqual({ title: 'Conflict', status: 409 });
  });

  it('sends public endpoints without Authorization and never ends the session for them', async () => {
    upstream = () => json({ errors: { token: ['bad'] } }, 400);
    const res = await POST(
      req('auth/activate', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }),
      ctx('auth/activate'),
    );
    expect(res.status).toBe(400);
    expect(calls[0].headers.get('authorization')).toBeNull();
    expect(res.headers.get('x-session-ended')).toBeNull();
  });

  it('returns 502 problem+json on a network error', async () => {
    upstream = () => {
      throw new TypeError('fetch failed');
    };
    const res = await GET(req('projects', { cookies: { pt_at: 'a', pt_rt: 'r' } }), ctx('projects'));
    expect(res.status).toBe(502);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
  });

  it('rejects a traversal path with 400 and calls nothing', async () => {
    upstream = () => json({});
    const res = await GET(req('x', { cookies: { pt_at: 'a', pt_rt: 'r' } }), { params: Promise.resolve({ path: ['..', 'health'] }) });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe('request guards', () => {
  it('requires the X-PT-Client header', async () => {
    upstream = () => json({});
    const r = new NextRequest(`${APP}/bff/api/projects`, { headers: { cookie: 'pt_at=a; pt_rt=r' } });
    const res = await GET(r, ctx('projects'));
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('requires a same-origin Origin on mutating methods', async () => {
    upstream = () => json({});
    const res = await POST(
      req('projects', { method: 'POST', cookies: { pt_at: 'a', pt_rt: 'r' }, headers: { Origin: 'http://evil.test', 'content-type': 'application/json' }, body: '{}' }),
      ctx('projects'),
    );
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('rejects a non-JSON body with 415', async () => {
    upstream = () => json({});
    const res = await POST(
      req('projects', { method: 'POST', cookies: { pt_at: 'a', pt_rt: 'r' }, headers: { 'content-type': 'text/plain' }, body: 'hi' }),
      ctx('projects'),
    );
    expect(res.status).toBe(415);
  });

  it('rejects a body over 1 MiB with 413', async () => {
    upstream = () => json({});
    const res = await POST(
      req('projects', {
        method: 'POST',
        cookies: { pt_at: 'a', pt_rt: 'r' },
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ x: 'a'.repeat(1024 * 1024 + 1) }),
      }),
      ctx('projects'),
    );
    expect(res.status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it('forwards multipart only for PUT users/me/photo, with its boundary, up to the upload limit', async () => {
    upstream = () => new Response(null, { status: 204 });
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), 'me.jpg');
    const encoded = new Request('http://x', { method: 'POST', body: form });
    const type = encoded.headers.get('content-type')!;
    const bytes = await encoded.text();
    const upload = (path: string, method = 'PUT', body = bytes) =>
      new NextRequest(`${APP}/bff/api/${path}`, {
        method,
        headers: { 'X-PT-Client': 'web', Origin: APP, cookie: 'pt_at=a; pt_rt=r', 'content-type': type },
        body,
      });

    const ok = await PUT(upload('users/me/photo'), ctx('users/me/photo'));
    expect(ok.status).toBe(204);
    expect(calls[0].headers.get('content-type')).toBe(type);
    expect(calls[0].url).toBe(`${API}/api/users/me/photo`);

    expect((await PUT(upload('users/me/profile'), ctx('users/me/profile'))).status).toBe(415);
    expect((await POST(upload('users/me/photo', 'POST'), ctx('users/me/photo'))).status).toBe(415);
    const tooBig = await PUT(upload('users/me/photo', 'PUT', 'a'.repeat(2 * 1024 * 1024 + 64 * 1024 + 1)), ctx('users/me/photo'));
    expect(tooBig.status).toBe(413);
    expect(calls).toHaveLength(1);
  });
});

describe('session refresh', () => {
  it('refreshes first when the access cookie is missing, then re-issues both cookies', async () => {
    upstream = (c) => (c.url.endsWith('/api/auth/refresh') ? json(tokens(2)) : json({ ok: true }));
    const res = await GET(req('auth/me', { cookies: { pt_rt: 'rt1' } }), ctx('auth/me'));
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url)).toEqual([`${API}/api/auth/refresh`, `${API}/api/auth/me`]);
    expect(JSON.parse(calls[0].body!)).toEqual({ refreshToken: 'rt1' });
    expect(calls[1].headers.get('authorization')).toBe('Bearer at2');
    const cookies = setCookies(res).join('\n');
    expect(cookies).toMatch(/pt_at=at2/);
    expect(cookies).toMatch(/pt_rt=rt2/);
  });

  it('on 401 refreshes once and retries once', async () => {
    let n = 0;
    upstream = (c) => {
      if (c.url.endsWith('/api/auth/refresh')) return json(tokens(3));
      n++;
      return n === 1 ? new Response(null, { status: 401 }) : json({ ok: true });
    };
    const res = await GET(req('projects', { cookies: { pt_at: 'old', pt_rt: 'rt1' } }), ctx('projects'));
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url.replace(API, ''))).toEqual(['/api/projects', '/api/auth/refresh', '/api/projects']);
    expect(calls[2].headers.get('authorization')).toBe('Bearer at3');
  });

  it('when refresh fails: clears both cookies and answers 401 + X-Session-Ended', async () => {
    upstream = (c) => (c.url.endsWith('/api/auth/refresh') ? new Response(null, { status: 401 }) : new Response(null, { status: 401 }));
    const res = await GET(req('projects', { cookies: { pt_at: 'old', pt_rt: 'bad' } }), ctx('projects'));
    expect(res.status).toBe(401);
    expect(res.headers.get('x-session-ended')).toBe('1');
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const cookies = setCookies(res).join('\n');
    expect(cookies).toMatch(/pt_at=;.*Max-Age=0/i);
    expect(cookies).toMatch(/pt_rt=;.*Max-Age=0/i);
  });

  it('with no session cookies answers 401 + X-Session-Ended without calling the service', async () => {
    upstream = () => json({});
    const res = await GET(req('projects'), ctx('projects'));
    expect(res.status).toBe(401);
    expect(res.headers.get('x-session-ended')).toBe('1');
    expect(calls).toHaveLength(0);
  });
});
