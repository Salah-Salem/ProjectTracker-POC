// Server-only: refresh-and-retry around one upstream call (contracts/bff.md "Token refresh").
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, clearSessionCookies, isTokenResponse, type TokenResponse } from './cookies';
import { apiBaseUrl, callUpstream, logUpstreamFailure, problem } from './upstream';

export const SESSION_ENDED_HEADER = 'X-Session-Ended';

export async function refreshTokens(refreshToken: string): Promise<TokenResponse | null> {
  try {
    const res = await callUpstream(
      new URL('/api/auth/refresh', apiBaseUrl()),
      'POST',
      new Headers({ 'content-type': 'application/json', accept: 'application/json' }),
      JSON.stringify({ refreshToken }),
    );
    if (!res.ok) {
      logUpstreamFailure('refresh', res.status);
      return null;
    }
    const body: unknown = await res.json();
    return isTokenResponse(body) ? body : null;
  } catch (e) {
    logUpstreamFailure('refresh', e instanceof Error ? e.name : 'error');
    return null;
  }
}

export function sessionEnded(): NextResponse {
  const res = problem(401, 'Session ended', undefined, { [SESSION_ENDED_HEADER]: '1' });
  clearSessionCookies(res);
  return res;
}

type Send = (accessToken: string | undefined) => Promise<Response>;

/**
 * Runs `send` with the session's access token: refreshes first when only `pt_rt` is present,
 * refreshes once on 401 and retries once. `isPublic` endpoints never end the session.
 * Returns the upstream response plus any re-issued tokens, or a ready session-ended response.
 */
export async function withSession(
  req: NextRequest,
  isPublic: boolean,
  send: Send,
): Promise<{ upstream: Response; tokens: TokenResponse | null } | { ended: NextResponse }> {
  let access = req.cookies.get(ACCESS_COOKIE)?.value || undefined;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value || undefined;
  let tokens: TokenResponse | null = null;

  if (!access && !refresh) {
    if (isPublic) return { upstream: await send(undefined), tokens };
    return { ended: sessionEnded() };
  }

  if (!access && refresh) {
    tokens = await refreshTokens(refresh);
    if (!tokens) {
      if (isPublic) {
        const ended = await send(undefined);
        return { upstream: ended, tokens: null };
      }
      return { ended: sessionEnded() };
    }
    access = tokens.accessToken;
  }

  let upstream = await send(access);
  if (upstream.status === 401 && refresh && !tokens && !isPublic) {
    tokens = await refreshTokens(refresh);
    if (!tokens) return { ended: sessionEnded() };
    upstream = await send(tokens.accessToken);
  }
  if (upstream.status === 401 && !isPublic) {
    logUpstreamFailure('request', 401);
    return { ended: sessionEnded() };
  }
  return { upstream, tokens };
}

