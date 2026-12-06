import { NextResponse, type NextRequest } from 'next/server';
import { setSessionCookies } from 'lib/bff/cookies';
import { checkClient } from 'lib/bff/guards';
import { withSession } from 'lib/bff/session';
import { apiBaseUrl, logUpstreamFailure, problem } from 'lib/bff/upstream';

// Streaming passthrough to the service's SignalR hub (`/hubs/notifications`).
// The browser never holds a token: the access token is added here from the session cookie,
// exactly like `/bff/api/*`. Transports: Server-Sent Events, falling back to long polling
// (Next route handlers cannot proxy WebSockets).
//
//   POST   /bff/hubs/notifications/negotiate   → negotiate
//   GET    /bff/hubs/notifications?id=…        → SSE stream / long poll
//   POST   /bff/hubs/notifications?id=…        → client → server frames (handshake, pings)
//   DELETE /bff/hubs/notifications?id=…        → close
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HUB_PATH = '/hubs/notifications';
const MAX_FRAME_BYTES = 64 * 1024;

type Ctx = { params: Promise<{ rest?: string[] }> };

/**
 * EventSource cannot send custom headers, so the SSE GET is accepted on the browser's own
 * same-origin signal instead of `X-PT-Client`. Everything else uses the shared BFF guard.
 */
function guard(req: NextRequest) {
  const isEventStream = req.method === 'GET' && (req.headers.get('accept') ?? '').includes('text/event-stream');
  if (isEventStream) return req.headers.get('sec-fetch-site') === 'same-origin' ? null : problem(403, 'Forbidden');
  return checkClient(req);
}

function upstreamUrl(rest: string[], search: string): URL | null {
  if (rest.length > 1 || (rest.length === 1 && rest[0] !== 'negotiate')) return null;
  const base = new URL(apiBaseUrl());
  return new URL(`${HUB_PATH}${rest.length ? '/negotiate' : ''}${search}`, base.origin);
}

async function readFrame(req: NextRequest): Promise<string | null> {
  if (req.method !== 'POST') return null;
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > MAX_FRAME_BYTES) throw new RangeError('frame too large');
  return text || null;
}

async function handle(req: NextRequest, ctx: Ctx): Promise<Response> {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { rest = [] } = await ctx.params;
  const url = upstreamUrl(rest, req.nextUrl.search);
  if (!url) return problem(404, 'Not found');

  let body: string | null;
  try {
    body = await readFrame(req);
  } catch {
    return problem(413, 'Payload too large');
  }

  const method = req.method.toUpperCase();
  try {
    const result = await withSession(req, false, (token) => {
      const headers = new Headers({ accept: req.headers.get('accept') ?? '*/*' });
      const type = req.headers.get('content-type');
      if (type) headers.set('content-type', type);
      if (token) headers.set('authorization', `Bearer ${token}`);
      return fetch(url, { method, headers, body: body ?? undefined, redirect: 'error', cache: 'no-store', signal: req.signal });
    });
    if ('ended' in result) return result.ended;
    const { upstream, tokens } = result;

    // `no-transform` keeps compression from buffering the event stream.
    const headers = new Headers({ 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
    const type = upstream.headers.get('content-type');
    if (type) headers.set('content-type', type);
    const hasBody = upstream.status !== 204 && upstream.status !== 304;
    const res = new NextResponse(hasBody ? upstream.body : null, { status: upstream.status, headers });
    if (tokens) setSessionCookies(res, tokens);
    return res;
  } catch (e) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    logUpstreamFailure(`${method} ${HUB_PATH}`, e instanceof Error ? e.name : 'error');
    return problem(502, 'Service unavailable');
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
