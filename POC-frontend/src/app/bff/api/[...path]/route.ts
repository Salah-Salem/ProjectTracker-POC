import { NextResponse, type NextRequest } from 'next/server';
import { setSessionCookies } from 'lib/bff/cookies';
import { withSession } from 'lib/bff/session';
import {
  BffError,
  buildUpstreamUrl,
  callUpstream,
  forwardHeaders,
  isPublicEndpoint,
  isUploadEndpoint,
  logUpstreamFailure,
  problem,
  readJsonBody,
  readUploadBody,
  rewriteLocation,
} from 'lib/bff/upstream';
import { checkClient } from 'lib/bff/guards';

// contracts/bff.md — `GET|POST|PUT|PATCH|DELETE /bff/api/{...path}`.
type Ctx = { params: Promise<{ path: string[] }> };

async function handle(req: NextRequest, ctx: Ctx): Promise<Response> {
  const method = req.method.toUpperCase();
  const guard = checkClient(req);
  if (guard) return guard;

  let url: URL;
  let body: string | ArrayBuffer | null = null;
  try {
    const { path } = await ctx.params;
    url = buildUpstreamUrl(path ?? [], req.nextUrl.search);
    if (method !== 'GET' && method !== 'HEAD') {
      body = isUploadEndpoint(path ?? [], method) ? await readUploadBody(req) : await readJsonBody(req);
    }
  } catch (e) {
    if (e instanceof BffError) return problem(e.status, e.title, e.detail);
    throw e;
  }

  const { path } = await ctx.params;
  const isPublic = isPublicEndpoint(path);
  try {
    const result = await withSession(req, isPublic, (token) =>
      callUpstream(url, method, forwardHeaders(req.headers, token), body),
    );
    if ('ended' in result) return result.ended;
    const { upstream, tokens } = result;

    const headers = new Headers({ 'cache-control': 'no-store' });
    const type = upstream.headers.get('content-type');
    if (type) headers.set('content-type', type);
    const location = rewriteLocation(upstream.headers.get('location'));
    if (location) headers.set('location', location);
    const hasBody = upstream.status !== 204 && upstream.status !== 304;
    const res = new NextResponse(hasBody ? await upstream.arrayBuffer() : null, { status: upstream.status, headers });
    if (tokens) setSessionCookies(res, tokens);
    return res;
  } catch (e) {
    logUpstreamFailure(`${method} /api/${path.join('/')}`, e instanceof Error ? e.name : 'error');
    return problem(502, 'Service unavailable');
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
