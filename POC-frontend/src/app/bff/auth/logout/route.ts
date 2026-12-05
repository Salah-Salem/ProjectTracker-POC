import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSessionCookies } from 'lib/bff/cookies';
import { checkClient } from 'lib/bff/guards';
import { refreshTokens } from 'lib/bff/session';
import { apiBaseUrl, callUpstream, logUpstreamFailure } from 'lib/bff/upstream';

// contracts/bff.md — `POST /bff/auth/logout`: always 204, always clears the cookies.
export async function POST(req: NextRequest): Promise<Response> {
  const guard = checkClient(req);
  if (guard) return guard;

  let access = req.cookies.get(ACCESS_COOKIE)?.value || undefined;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value || undefined;
  try {
    if (!access && refresh) access = (await refreshTokens(refresh))?.accessToken;
    if (access) {
      const res = await callUpstream(
        new URL('/api/auth/logout', apiBaseUrl()),
        'POST',
        new Headers({ accept: 'application/json', authorization: `Bearer ${access}` }),
        null,
      );
      if (!res.ok) logUpstreamFailure('logout', res.status);
    }
  } catch (e) {
    logUpstreamFailure('logout', e instanceof Error ? e.name : 'error');
  }

  const res = new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  clearSessionCookies(res);
  return res;
}
