import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from 'lib/safe-next';

// research R3 — an optimistic check only ("has pt_rt" = maybe signed in). The BFF and the
// service decide access; this just avoids flashing protected pages to anonymous visitors.
const PUBLIC_PATHS = ['/sign-in', '/register', '/activate', '/forgot-password', '/reset-password', '/confirm-email'];
const SIGNED_IN_BOUNCE = ['/sign-in', '/register'];

const matches = (pathname: string, paths: string[]) => paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = !!request.cookies.get('pt_rt')?.value;

  if (matches(pathname, PUBLIC_PATHS)) {
    if (hasSession && matches(pathname, SIGNED_IN_BOUNCE)) {
      const target = safeNext(request.nextUrl.searchParams.get('next'));
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (!hasSession) {
    const url = new URL('/sign-in', request.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the BFF, Next internals, fonts and static files (icons, manifest, images).
  matcher: ['/((?!bff/|_next/|fonts/|.*\\.svg|.*\\.png|.*\\.ico|.*\\.json|.*\\.txt|.*\\.woff2?|.*\\.ttf).*)'],
};
