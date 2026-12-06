// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as session } from 'app/bff/auth/session/route';

// `POST /bff/auth/session` — called before the notification WebSocket (re)connects.
const APP = 'http://localhost:3000';
const API = 'http://api.test:5112';

let calls: string[];
let upstream: () => Response;

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return upstream();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function post(cookies?: string, headers: Record<string, string> = { 'X-PT-Client': 'web', Origin: APP }) {
  const h = new Headers(headers);
  if (cookies) h.set('cookie', cookies);
  return new NextRequest(`${APP}/bff/auth/session`, { method: 'POST', headers: h });
}

describe('POST /bff/auth/session', () => {
  it('is 204 without re-issuing cookies when the service accepts the access cookie', async () => {
    upstream = () => new Response('{}', { status: 200 });
    const res = await session(post('pt_at=AT; pt_rt=RT'));
    expect(res.status).toBe(204);
    expect(calls).toEqual([`${API}/api/auth/me`]);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it('refreshes when the service rejects a present access cookie (e.g. after an API restart)', async () => {
    const responses = [
      new Response(null, { status: 401 }),
      new Response(JSON.stringify({ accessToken: 'AT2', refreshToken: 'RT2', expiresIn: 900 }), { status: 200 }),
      new Response('{}', { status: 200 }),
    ];
    upstream = () => responses.shift()!;
    const res = await session(post('pt_at=STALE; pt_rt=RT'));
    expect(res.status).toBe(204);
    expect(calls).toEqual([`${API}/api/auth/me`, `${API}/api/auth/refresh`, `${API}/api/auth/me`]);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('pt_at=AT2;'))).toBe(true);
  });

  it('ends the session when a rejected access cookie cannot be refreshed', async () => {
    upstream = () => new Response(null, { status: 401 });
    const res = await session(post('pt_at=STALE; pt_rt=bad'));
    expect(res.status).toBe(401);
    expect(res.headers.get('X-Session-Ended')).toBe('1');
  });

  it('is 502, not session-ended, when the service is unreachable', async () => {
    upstream = () => {
      throw new TypeError('fetch failed');
    };
    const res = await session(post('pt_at=AT; pt_rt=RT'));
    expect(res.status).toBe(502);
    expect(res.headers.get('X-Session-Ended')).toBeNull();
  });

  it('refreshes and re-issues both cookies when only the refresh cookie is left', async () => {
    upstream = () => new Response(JSON.stringify({ accessToken: 'AT2', refreshToken: 'RT2', expiresIn: 900 }), { status: 200 });
    const res = await session(post('pt_rt=RT'));
    expect(res.status).toBe(204);
    expect(calls).toEqual([`${API}/api/auth/refresh`]);
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith('pt_at=AT2;'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('pt_rt=RT2;'))).toBe(true);
  });

  it('ends the session when the refresh fails or there is no session', async () => {
    upstream = () => new Response(null, { status: 401 });
    for (const cookies of ['pt_rt=bad', undefined]) {
      const res = await session(post(cookies));
      expect(res.status).toBe(401);
      expect(res.headers.get('X-Session-Ended')).toBe('1');
    }
  });

  it('applies the BFF guards', async () => {
    expect((await session(post('pt_at=AT', { Origin: APP }))).status).toBe(403);
    expect((await session(post('pt_at=AT', { 'X-PT-Client': 'web', Origin: 'https://evil.test' }))).status).toBe(403);
  });
});
