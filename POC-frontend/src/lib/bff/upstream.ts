// Server-only: path guard and upstream request builder (contracts/bff.md).
import { NextResponse } from 'next/server';
import { LOCALE_COOKIE, resolveLocale, type Locale } from 'i18n/locale';

export const MAX_BODY_BYTES = 1024 * 1024;
/** The service accepts photos up to 2 MiB; leave room for the multipart envelope. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 + 64 * 1024;
const FORWARDED_HEADERS = ['accept', 'content-type'] as const;
const PUBLIC_AUTH = new Set(['register', 'activate', 'accept-invitation', 'forgot-password', 'reset-password', 'confirm-email']);

export class BffError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail?: string,
  ) {
    super(title);
  }
}

export function apiBaseUrl(): string {
  return process.env.PT_API_BASE_URL ?? 'http://localhost:5112';
}

function assertOrigin(base: string): string {
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new BffError(500, 'Misconfigured service address');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new BffError(500, 'Misconfigured service address');
  return parsed.origin;
}

/** Maps catch-all segments onto `{base}/api/...`, rejecting anything that could escape it. */
export function buildUpstreamUrl(segments: string[], search: string, base: string = apiBaseUrl()): URL {
  const origin = assertOrigin(base);
  if (segments.length === 0) throw new BffError(400, 'Bad request', 'Empty path.');
  const clean = segments.map((raw) => {
    let seg: string;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      throw new BffError(400, 'Bad request', 'Invalid path.');
    }
    if (seg === '' || seg === '.' || seg === '..' || /[/\\]/.test(seg) || /%2f|%5c/i.test(raw) || /%2f|%5c/i.test(seg)) {
      throw new BffError(400, 'Bad request', 'Invalid path.');
    }
    return encodeURIComponent(seg);
  });
  const url = new URL(`/api/${clean.join('/')}${search}`, origin);
  if (url.origin !== origin) throw new BffError(400, 'Bad request', 'Invalid path.');
  return url;
}

export function isPublicEndpoint(segments: string[]): boolean {
  return segments.length === 2 && segments[0] === 'auth' && PUBLIC_AUTH.has(segments[1]);
}

/** The language the site is shown in for this request: the language cookie, else the browser's Accept-Language. */
export function siteLanguage(incoming: Headers): Locale {
  const cookie = (incoming.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === LOCALE_COOKIE)?.[1];
  return resolveLocale(cookie, incoming.get('accept-language'));
}

/**
 * Only Accept and Content-Type pass; Authorization is added from the session cookie. Accept-Language is set to the
 * site's language (not the browser's), so the service writes emails in the language the user sees the site in.
 */
export function forwardHeaders(incoming: Headers, accessToken?: string): Headers {
  const out = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const v = incoming.get(name);
    if (v) out.set(name, v);
  }
  out.set('accept-language', siteLanguage(incoming));
  if (!out.has('accept')) out.set('accept', 'application/json');
  if (accessToken) out.set('authorization', `Bearer ${accessToken}`);
  return out;
}

/** The only route that takes a file: `PUT /api/users/me/photo` (multipart/form-data). */
export function isUploadEndpoint(segments: string[], method: string): boolean {
  return method === 'PUT' && segments.length === 3 && segments[0] === 'users' && segments[1] === 'me' && segments[2] === 'photo';
}

export async function callUpstream(url: URL, method: string, headers: Headers, body: string | ArrayBuffer | null): Promise<Response> {
  return fetch(url.toString(), {
    method,
    headers,
    body: body ?? undefined,
    redirect: 'error',
    cache: 'no-store',
  });
}

export function problem(status: number, title: string, detail?: string, headers: Record<string, string> = {}): NextResponse {
  return new NextResponse(JSON.stringify({ type: 'about:blank', title, status, ...(detail ? { detail } : {}) }), {
    status,
    headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store', ...headers },
  });
}

/** Reads a JSON body for a mutating request, enforcing the type and size rules. */
export async function readJsonBody(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) throw new BffError(413, 'Payload too large');
  const text = await req.text();
  if (!text) return null;
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) throw new BffError(413, 'Payload too large');
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new BffError(415, 'Unsupported media type');
  return text;
}

/** Reads the multipart body of an upload endpoint, enforcing the type and size rules. */
export async function readUploadBody(req: Request): Promise<ArrayBuffer> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_UPLOAD_BYTES) throw new BffError(413, 'Payload too large');
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'multipart/form-data') throw new BffError(415, 'Unsupported media type');
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new BffError(413, 'Payload too large');
  return bytes;
}

/** Rewrites `{service}/api/x` or `/api/x` to `/bff/api/x`. */
export function rewriteLocation(location: string | null, base: string = apiBaseUrl()): string | null {
  if (!location) return null;
  try {
    const u = new URL(location, base);
    if (u.origin !== new URL(base).origin || !u.pathname.startsWith('/api/')) return null;
    return `/bff${u.pathname}${u.search}`;
  } catch {
    return null;
  }
}

export function logUpstreamFailure(context: string, status: number | string): void {
  // Never log tokens or bodies (plan.md Constitution Check V).
  console.warn(`[bff] ${context} failed: ${status}`);
}
