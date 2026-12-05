import { describe, expect, it } from 'vitest';
import { safeNext } from 'lib/safe-next';

// data-model.md §6 `/sign-in`.next; research R3 (no open redirect).
describe('safeNext', () => {
  it.each(['/tasks/1', '/projects/2?tab=tasks&status=New', '/my/time?from=2026-11-01#x', '/'])('accepts %s', (p) => {
    expect(safeNext(p)).toBe(p);
  });

  it.each([
    '//evil.test/x',
    '/\\evil.test',
    '\\\\evil.test',
    'https://evil.test',
    'javascript:alert(1)',
    'tasks/1',
    '',
    '/sign-in?next=/x',
    '/bff/api/auth/me',
  ])('rejects %s', (p) => {
    expect(safeNext(p)).toBe('/dashboard');
  });

  it('falls back for null and undefined, with a custom fallback', () => {
    expect(safeNext(null)).toBe('/dashboard');
    expect(safeNext(undefined, '/projects')).toBe('/projects');
  });
});
