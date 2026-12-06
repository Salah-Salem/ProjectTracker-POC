import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, setSessionCookies } from 'lib/bff/cookies';
import { checkClient } from 'lib/bff/guards';
import { refreshTokens, sessionEnded } from 'lib/bff/session';

/**
 * `POST /bff/auth/session` — makes sure a valid access-token cookie is present, refreshing it
 * when only the refresh cookie is left. Called right before the notification WebSocket
 * (re)connects, because the WebSocket handshake is proxied by a rewrite and cannot refresh itself.
 * 204 when the session is usable; 401 + `X-Session-Ended` when it is not.
 */
export async function POST(req: NextRequest): Promise<Response> {
  const guard = checkClient(req);
  if (guard) return guard;

  const ok = () => new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  if (req.cookies.get(ACCESS_COOKIE)?.value) return ok();

  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  const tokens = refresh ? await refreshTokens(refresh) : null;
  if (!tokens) return sessionEnded();

  const res = ok();
  setSessionCookies(res, tokens);
  return res;
}
