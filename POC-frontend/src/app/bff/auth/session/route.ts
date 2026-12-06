import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, setSessionCookies } from 'lib/bff/cookies';
import { checkClient } from 'lib/bff/guards';
import { refreshTokens, sessionEnded, withSession } from 'lib/bff/session';
import { apiBaseUrl, callUpstream, problem } from 'lib/bff/upstream';

/**
 * `POST /bff/auth/session` — makes sure the access-token cookie holds a token the API accepts,
 * refreshing it when it is missing or rejected. Called right before the notification WebSocket
 * (re)connects, because the WebSocket handshake is proxied by a rewrite and cannot refresh itself.
 *
 * The cookie's mere presence is not enough: a token the API no longer accepts (API restarted with
 * new keys, user deactivated, database reseeded) would make every handshake fail with a 401 the
 * browser cannot see, so a present token is checked against `/api/auth/me` (refresh on 401).
 * 204 when the session is usable; 401 + `X-Session-Ended` when it is not; 502 if the API is down.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const guard = checkClient(req);
  if (guard) return guard;

  const ok = () => new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } });

  // Only the refresh cookie is left: a freshly issued token needs no check.
  if (!req.cookies.get(ACCESS_COOKIE)?.value) {
    const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
    const tokens = refresh ? await refreshTokens(refresh) : null;
    if (!tokens) return sessionEnded();
    const res = ok();
    setSessionCookies(res, tokens);
    return res;
  }

  const probe = (accessToken: string | undefined) =>
    callUpstream(
      new URL('/api/auth/me', apiBaseUrl()),
      'GET',
      new Headers({ accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) }),
      null,
    );

  let result: Awaited<ReturnType<typeof withSession>>;
  try {
    result = await withSession(req, false, probe);
  } catch {
    return problem(502, 'Upstream unavailable'); // not a session problem; the client retries later
  }
  if ('ended' in result) return result.ended;
  if (!result.upstream.ok) return problem(502, 'Upstream unavailable');

  const res = ok();
  if (result.tokens) setSessionCookies(res, result.tokens);
  return res;
}
