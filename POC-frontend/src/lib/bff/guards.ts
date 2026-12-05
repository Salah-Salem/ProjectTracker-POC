// Server-only: CSRF guards shared by every `/bff/*` route (contracts/bff.md "Common request rules").
import type { NextRequest } from 'next/server';
import { problem } from './upstream';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Returns a 403 response when the request fails a guard, otherwise null. */
export function checkClient(req: NextRequest) {
  if (req.headers.get('x-pt-client') !== 'web') return problem(403, 'Forbidden');
  if (MUTATING.has(req.method.toUpperCase())) {
    const origin = req.headers.get('origin');
    if (!origin || origin !== req.nextUrl.origin) return problem(403, 'Forbidden');
  }
  return null;
}
