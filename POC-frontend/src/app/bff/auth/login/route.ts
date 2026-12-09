import { NextResponse, type NextRequest } from 'next/server';
import { isTokenResponse, setSessionCookies } from 'lib/bff/cookies';
import { checkClient } from 'lib/bff/guards';
import { apiBaseUrl, BffError, callUpstream, logUpstreamFailure, problem, readJsonBody, siteLanguage } from 'lib/bff/upstream';

// contracts/bff.md — `POST /bff/auth/login`: tokens go into HttpOnly cookies, never the body.
export async function POST(req: NextRequest): Promise<Response> {
  const guard = checkClient(req);
  if (guard) return guard;

  let body: string | null;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    if (e instanceof BffError) return problem(e.status, e.title, e.detail);
    throw e;
  }

  let upstream: Response;
  try {
    upstream = await callUpstream(
      new URL('/api/auth/login', apiBaseUrl()),
      'POST',
      // The site language at sign-in is remembered on the account (for emails).
      new Headers({ 'content-type': 'application/json', accept: 'application/json', 'accept-language': siteLanguage(req.headers) }),
      body ?? '{}',
    );
  } catch (e) {
    logUpstreamFailure('login', e instanceof Error ? e.name : 'error');
    return problem(502, 'Service unavailable');
  }

  if (!upstream.ok) {
    const type = upstream.headers.get('content-type') ?? 'application/problem+json';
    return new NextResponse(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: { 'content-type': type, 'cache-control': 'no-store' },
    });
  }

  const tokens: unknown = await upstream.json().catch(() => null);
  if (!isTokenResponse(tokens)) {
    logUpstreamFailure('login', 'unexpected response');
    return problem(502, 'Service unavailable');
  }
  const res = new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  setSessionCookies(res, tokens);
  return res;
}
