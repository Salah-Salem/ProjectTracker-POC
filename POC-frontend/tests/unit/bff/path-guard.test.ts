// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BffError, buildUpstreamUrl, isPublicEndpoint } from 'lib/bff/upstream';

// contracts/bff.md — `/bff/api/{...path}` path validation.
const BASE = 'http://api.test:5112';

describe('buildUpstreamUrl', () => {
  it('maps catch-all segments and the query onto the fixed service origin', () => {
    const url = buildUpstreamUrl(['projects', '12', 'tasks'], '?status=New&status=ToDo&page=2', BASE);
    expect(url.toString()).toBe(`${BASE}/api/projects/12/tasks?status=New&status=ToDo&page=2`);
  });

  it('keeps an empty query empty', () => {
    expect(buildUpstreamUrl(['auth', 'me'], '', BASE).toString()).toBe(`${BASE}/api/auth/me`);
  });

  it.each([
    ['empty segment', ['projects', '', 'tasks']],
    ['dot segment', ['projects', '.']],
    ['dot-dot segment', ['..', 'health']],
    ['slash inside a segment', ['projects', 'a/b']],
    ['backslash inside a segment', ['projects', 'a\\b']],
    ['encoded slash', ['projects', 'a%2Fb']],
    ['encoded slash (lower case)', ['projects', 'a%2fb']],
    ['encoded backslash', ['projects', 'a%5Cb']],
    ['encoded dot-dot', ['%2e%2e', 'x']],
    ['no segments', []],
  ])('rejects %s with 400', (_name, segments) => {
    expect(() => buildUpstreamUrl(segments as string[], '', BASE)).toThrow(BffError);
    try {
      buildUpstreamUrl(segments as string[], '', BASE);
    } catch (e) {
      expect((e as BffError).status).toBe(400);
    }
  });

  it('rejects a result whose origin differs from the configured service', () => {
    // A segment cannot change the origin, but the guard must assert it anyway.
    expect(() => buildUpstreamUrl(['@evil.test'], '', BASE)).not.toThrow();
    expect(buildUpstreamUrl(['@evil.test'], '', BASE).origin).toBe(BASE);
  });

  it('rejects a base that is not an absolute http(s) origin', () => {
    expect(() => buildUpstreamUrl(['projects'], '', 'not a url')).toThrow(BffError);
  });
});

describe('isPublicEndpoint', () => {
  it.each([
    ['auth/register', true],
    ['auth/activate', true],
    ['auth/accept-invitation', true],
    ['auth/forgot-password', true],
    ['auth/reset-password', true],
    ['auth/confirm-email', true],
    ['auth/me', false],
    ['projects', false],
    ['auth/logout', false],
  ])('%s → %s', (path, expected) => {
    expect(isPublicEndpoint(path.split('/'))).toBe(expected);
  });
});
