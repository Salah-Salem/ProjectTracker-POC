import { ApiError } from 'lib/api/client';

// research R15 / data-model.md §5 "Problem Details mapping": field errors become message keys
// that `Field` translates; the service text is kept in `types.server` for reference.

export type FormMessage = { messageKey: string; detail?: string };

export type ApplyOptions = {
  /** Field names the form knows; service keys are camelCase and match them directly. */
  fields: readonly string[];
  /** Optional per-field message keys, e.g. `{ workDate: 'errors.field.workDate.future' }`. */
  fieldHints?: Record<string, string>;
  /** Maps a 409 onto one field (e.g. a duplicate project key). */
  conflictField?: { field: string; messageKey: string };
};

const KIND_KEYS: Record<ApiError['kind'], string | null> = {
  SessionEnded: null,
  Unauthorized: 'errors.unauthorized',
  Validation: 'errors.validation',
  BadRequest: 'errors.badRequest',
  Forbidden: 'errors.forbidden',
  NotFound: 'errors.notFound',
  Conflict: 'errors.conflict',
  RateLimited: 'errors.rateLimited',
  Unavailable: 'errors.unavailable',
};

/** The generic message key for any error (null for SessionEnded, which the global handler owns). */
export function errorMessageKey(err: unknown): string | null {
  if (!(err instanceof ApiError)) return 'errors.unavailable';
  return KIND_KEYS[err.kind];
}

/** Applies an error to a react-hook-form form; returns the form-level message, if any. */
export function applyApiError<TSetError extends (...args: never[]) => void>(
  err: unknown,
  setError: TSetError,
  opts: ApplyOptions,
): FormMessage | null {
  if (!(err instanceof ApiError)) return { messageKey: 'errors.unavailable' };
  const set = setError as unknown as (name: string, error: { type: string; message: string; types?: Record<string, string> }) => void;
  const known = new Set(opts.fields);

  if (err.kind === 'SessionEnded') return null;

  if (err.kind === 'Conflict' && opts.conflictField && known.has(opts.conflictField.field)) {
    set(opts.conflictField.field, { type: 'server', message: opts.conflictField.messageKey, types: { server: err.detail ?? '' } });
    return null;
  }

  if (err.kind === 'Validation') {
    let unmatched = false;
    for (const [key, messages] of Object.entries(err.fieldErrors)) {
      const field = key.length > 0 ? key[0].toLowerCase() + key.slice(1) : key;
      if (known.has(field)) {
        set(field, {
          type: 'server',
          message: opts.fieldHints?.[field] ?? 'errors.field.invalid',
          types: { server: messages.join(' ') },
        });
      } else {
        unmatched = true;
      }
    }
    if (!unmatched) return null;
  }

  const messageKey = KIND_KEYS[err.kind] ?? 'errors.unavailable';
  return err.detail ? { messageKey, detail: err.detail } : { messageKey };
}

