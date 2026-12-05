// Server-only: session cookie helpers (data-model.md §1). Tokens never reach browser scripts.
import type { NextResponse } from 'next/server';

export const ACCESS_COOKIE = 'pt_at';
export const REFRESH_COOKIE = 'pt_rt';
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;
const ACCESS_SKEW = 30;

export type TokenResponse = { accessToken: string; refreshToken: string; expiresIn: number };

function secure(): boolean {
  const flag = process.env.PT_COOKIE_SECURE;
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test';
}

const base = () => ({ httpOnly: true, sameSite: 'lax' as const, path: '/', secure: secure() });

export function setSessionCookies(res: NextResponse, t: TokenResponse): void {
  res.cookies.set(ACCESS_COOKIE, t.accessToken, { ...base(), maxAge: Math.max(t.expiresIn - ACCESS_SKEW, 1) });
  res.cookies.set(REFRESH_COOKIE, t.refreshToken, { ...base(), maxAge: REFRESH_MAX_AGE });
}

export function clearSessionCookies(res: NextResponse): void {
  res.cookies.set(ACCESS_COOKIE, '', { ...base(), maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { ...base(), maxAge: 0 });
}

export function isTokenResponse(v: unknown): v is TokenResponse {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.accessToken === 'string' && typeof o.refreshToken === 'string' && typeof o.expiresIn === 'number';
}
