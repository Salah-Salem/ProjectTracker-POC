import { describe, expect, it, vi } from 'vitest';
import { ApiError } from 'lib/api/client';
import { applyApiError } from 'lib/forms';

// data-model.md §5 "Problem Details mapping"; spec FR-026, FR-038.
function setup() {
  const setError = vi.fn();
  return { setError };
}

describe('applyApiError', () => {
  it('maps camelCase service field errors onto known fields as translatable keys', () => {
    const { setError } = setup();
    const err = new ApiError('Validation', 400, { fieldErrors: { name: ['Name is required.'] } });
    const result = applyApiError(err, setError, { fields: ['name', 'key'] });
    expect(setError).toHaveBeenCalledWith('name', {
      type: 'server',
      message: 'errors.field.invalid',
      types: { server: 'Name is required.' },
    });
    expect(result).toBeNull();
  });

  it('uses a known hint key for a field when one is configured', () => {
    const { setError } = setup();
    const err = new ApiError('Validation', 400, { fieldErrors: { workDate: ['Cannot be in the future.'] } });
    applyApiError(err, setError, { fields: ['workDate'], fieldHints: { workDate: 'errors.field.workDate.future' } });
    expect(setError).toHaveBeenCalledWith('workDate', expect.objectContaining({ message: 'errors.field.workDate.future' }));
  });

  it('sends unknown field keys and the detail to the form-level message', () => {
    const { setError } = setup();
    const err = new ApiError('Validation', 400, { fieldErrors: { somethingElse: ['x'] }, detail: 'More info' });
    const result = applyApiError(err, setError, { fields: ['name'] });
    expect(setError).not.toHaveBeenCalled();
    expect(result).toEqual({ messageKey: 'errors.validation', detail: 'More info' });
  });

  it('maps a conflict to a field when the caller says which field it concerns (duplicate key)', () => {
    const { setError } = setup();
    const err = new ApiError('Conflict', 409, { detail: 'A project with key WEB already exists.' });
    const result = applyApiError(err, setError, {
      fields: ['key'],
      conflictField: { field: 'key', messageKey: 'errors.field.key.taken' },
    });
    expect(setError).toHaveBeenCalledWith('key', expect.objectContaining({ message: 'errors.field.key.taken' }));
    expect(result).toBeNull();
  });

  it.each([
    ['Forbidden', 403, 'errors.forbidden'],
    ['NotFound', 404, 'errors.notFound'],
    ['Conflict', 409, 'errors.conflict'],
    ['RateLimited', 429, 'errors.rateLimited'],
    ['Unauthorized', 401, 'errors.unauthorized'],
    ['BadRequest', 400, 'errors.badRequest'],
    ['Unavailable', 503, 'errors.unavailable'],
  ] as const)('%s → form-level %s', (kind, status, key) => {
    const { setError } = setup();
    const result = applyApiError(new ApiError(kind, status, { detail: 'd' }), setError, { fields: [] });
    expect(result).toEqual({ messageKey: key, detail: 'd' });
  });

  it('leaves SessionEnded to the global handler', () => {
    const { setError } = setup();
    expect(applyApiError(new ApiError('SessionEnded', 401, {}), setError, { fields: [] })).toBeNull();
  });

  it('treats a non-ApiError as unavailable', () => {
    const { setError } = setup();
    expect(applyApiError(new Error('boom'), setError, { fields: [] })).toEqual({ messageKey: 'errors.unavailable' });
  });
});
