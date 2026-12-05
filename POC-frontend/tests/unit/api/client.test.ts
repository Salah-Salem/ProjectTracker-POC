import { describe, expect, it } from 'vitest';
import { ApiError, classify, unwrap } from 'lib/api/client';

// contracts/bff.md — "Client error classification".
const problem = (extra: Record<string, unknown> = {}) => ({ title: 'x', status: 0, ...extra });

describe('classify', () => {
  it('401 + X-Session-Ended → SessionEnded', () => {
    const e = classify(401, new Headers({ 'X-Session-Ended': '1' }), problem());
    expect(e.kind).toBe('SessionEnded');
  });

  it('401 without the header (e.g. bad sign-in) → Unauthorized', () => {
    expect(classify(401, new Headers(), problem()).kind).toBe('Unauthorized');
  });

  it('400 with errors → Validation with field errors', () => {
    const e = classify(400, new Headers(), problem({ errors: { name: ['Required'], 'labels.0': ['Too long'] } }));
    expect(e.kind).toBe('Validation');
    expect(e.fieldErrors).toEqual({ name: ['Required'], 'labels.0': ['Too long'] });
  });

  it('400 without errors → BadRequest', () => {
    expect(classify(400, new Headers(), problem({ detail: 'nope' })).kind).toBe('BadRequest');
  });

  it.each([
    [403, 'Forbidden'],
    [404, 'NotFound'],
    [409, 'Conflict'],
    [429, 'RateLimited'],
    [500, 'Unavailable'],
    [502, 'Unavailable'],
    [503, 'Unavailable'],
  ] as const)('%i → %s', (status, kind) => {
    expect(classify(status, new Headers(), problem()).kind).toBe(kind);
  });

  it('keeps the Problem Details detail for display in English', () => {
    expect(classify(409, new Headers(), problem({ detail: 'Changed by someone else' })).detail).toBe(
      'Changed by someone else',
    );
  });
});

describe('unwrap', () => {
  it('returns data on success', async () => {
    await expect(unwrap(Promise.resolve({ data: { id: 1 }, response: new Response('{}', { status: 200 }) }))).resolves.toEqual({
      id: 1,
    });
  });

  it('throws a classified ApiError on failure', async () => {
    const p = unwrap(
      Promise.resolve({ error: { title: 'Forbidden' }, response: new Response('', { status: 403 }) }),
    );
    await expect(p).rejects.toBeInstanceOf(ApiError);
    await expect(p).rejects.toMatchObject({ kind: 'Forbidden', status: 403 });
  });

  it('turns a network failure into Unavailable', async () => {
    await expect(unwrap(Promise.reject(new TypeError('Failed to fetch')))).rejects.toMatchObject({ kind: 'Unavailable' });
  });
});
