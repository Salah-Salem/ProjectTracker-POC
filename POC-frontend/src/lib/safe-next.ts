// data-model.md §6 `/sign-in`.next — only same-site app paths; never an open redirect (research R3).
const BLOCKED_PREFIXES = ['/sign-in', '/bff'];

export function safeNext(path: string | null | undefined, fallback = '/dashboard'): string {
  if (!path || typeof path !== 'string') return fallback;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(path)) return fallback;
  try {
    const url = new URL(path, 'http://app.invalid');
    if (url.origin !== 'http://app.invalid') return fallback;
    if (BLOCKED_PREFIXES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`) || url.pathname.startsWith(`${p}?`))) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return path;
}
