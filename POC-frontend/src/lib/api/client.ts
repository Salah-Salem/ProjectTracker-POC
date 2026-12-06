import createClient from 'openapi-fetch';
import type { paths } from './schema';
import type { ProblemDetails } from './types';

// contracts/bff.md "Client error classification".
export type ApiErrorKind =
  | 'SessionEnded'
  | 'Unauthorized'
  | 'Validation'
  | 'BadRequest'
  | 'Forbidden'
  | 'NotFound'
  | 'Conflict'
  | 'RateLimited'
  | 'Unavailable';

export type FieldErrors = Record<string, string[]>;

/** A task blocking a member's removal (the `openTasks` extension of a 409 from a member-removal endpoint). */
export type OpenTaskRef = { id: number; key: string; title: string };

export class ApiError extends Error {
  readonly fieldErrors: FieldErrors;
  readonly detail?: string;
  /** Present on a 409 refusing to remove a member who still has open tasks. */
  readonly openTasks?: OpenTaskRef[];

  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number,
    opts: { fieldErrors?: FieldErrors; detail?: string; openTasks?: OpenTaskRef[] } = {},
  ) {
    super(`${kind} (${status})`);
    this.name = 'ApiError';
    this.fieldErrors = opts.fieldErrors ?? {};
    this.detail = opts.detail;
    this.openTasks = opts.openTasks;
  }
}

const isOpenTaskRef = (v: unknown): v is OpenTaskRef =>
  !!v && typeof v === 'object' && typeof (v as OpenTaskRef).id === 'number' && typeof (v as OpenTaskRef).key === 'string';

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

function asProblem(body: unknown): ProblemDetails & { errors?: FieldErrors } {
  return body && typeof body === 'object' ? (body as ProblemDetails & { errors?: FieldErrors }) : {};
}

export function classify(status: number, headers: Headers, body: unknown): ApiError {
  const p = asProblem(body);
  const detail = typeof p.detail === 'string' ? p.detail : undefined;
  const errors = p.errors && typeof p.errors === 'object' && Object.keys(p.errors).length > 0 ? p.errors : undefined;
  if (status === 401) return new ApiError(headers.get('X-Session-Ended') === '1' ? 'SessionEnded' : 'Unauthorized', status, { detail });
  if (status === 400) return errors ? new ApiError('Validation', status, { fieldErrors: errors, detail }) : new ApiError('BadRequest', status, { detail });
  if (status === 422 && errors) return new ApiError('Validation', status, { fieldErrors: errors, detail });
  if (status === 403) return new ApiError('Forbidden', status, { detail });
  if (status === 404) return new ApiError('NotFound', status, { detail });
  if (status === 409) {
    const raw = (body as { openTasks?: unknown } | null)?.openTasks;
    const openTasks = Array.isArray(raw) ? raw.filter(isOpenTaskRef) : undefined;
    return new ApiError('Conflict', status, { detail, ...(openTasks?.length ? { openTasks } : {}) });
  }
  if (status === 413 || status === 415) return new ApiError('BadRequest', status, { detail });
  if (status === 429) return new ApiError('RateLimited', status, { detail });
  return new ApiError(status >= 400 && status < 500 ? 'BadRequest' : 'Unavailable', status, { detail });
}

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/** Resolves to the data of an openapi-fetch call or throws a classified ApiError. */
export async function unwrap<T>(call: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>;
  try {
    result = await call;
  } catch {
    throw new ApiError('Unavailable', 0);
  }
  const { data, error, response } = result;
  if (!response.ok || error !== undefined) throw classify(response.status, response.headers, error);
  return data as T;
}

const baseUrl = () => (typeof window === 'undefined' ? 'http://localhost/bff' : `${window.location.origin}/bff`);

/** The typed client. Every request goes through the same-origin BFF (research R2). */
export const api = createClient<paths>({
  baseUrl: baseUrl(),
  headers: { 'X-PT-Client': 'web' },
  credentials: 'same-origin',
  // Resolved per call, so instrumentation installed after import (tests, tracing) is honoured.
  fetch: (request: Request) => globalThis.fetch(request),
});

/** Calls the BFF's own (non-contract) routes, e.g. /bff/auth/login. */
export async function bffPost(path: '/auth/login' | '/auth/logout', body?: unknown): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: 'POST',
      headers: { 'X-PT-Client': 'web', 'content-type': 'application/json', accept: 'application/json' },
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Unavailable', 0);
  }
  if (!response.ok) {
    const problem: unknown = await response.json().catch(() => undefined);
    throw classify(response.status, response.headers, problem);
  }
}
