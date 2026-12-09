# BFF Contract: Project Tracker Web UI — Core Slice

These are same-origin Route Handlers in the web app. They exist only to keep service tokens
server-side (see research R2). They add no business behaviour. Everything below `/bff/api/` is
the spec 002 contract, unchanged.

**Server configuration** (server-only environment variables, never sent to the browser):

| Variable | Default | Meaning |
|---|---|---|
| `PT_API_BASE_URL` | `http://localhost:5112` (the service's launch-profile port) | Service origin. Only this origin is ever called. Also read by `next.config.js` at build time for the hub rewrite |
| `PT_COOKIE_SECURE` | `true` unless `NODE_ENV=development` | Sets the `Secure` flag on the session cookies |

## Common request rules

| Rule | On failure |
|---|---|
| Header `X-PT-Client: web` is required on every `/bff/*` route-handler request (not on the `/bff/hubs/notifications` rewrite, whose `Origin` the service checks) | `403` problem+json, `title: "Forbidden"` |
| Mutating methods (POST/PUT/PATCH/DELETE) need an `Origin` equal to the app's own origin | `403` |
| Body: JSON only (`Content-Type: application/json`), max 1 MiB. Single exception: `PUT /bff/api/users/me/photo` takes `multipart/form-data`, max 2 MiB + 64 KiB | `415` / `413` |
| Errors produced by the BFF itself | RFC 9457 problem+json, so the client handles every error the same way |
| No CORS headers; `OPTIONS` is never answered with allow headers | — |

## `POST /bff/auth/login`

- **Request**: `{ "email": string, "password": string }`
- **Calls**: `POST {PT_API_BASE_URL}/api/auth/login`
- **Responses**:

  | Status | Meaning | Effect |
  |---|---|---|
  | `204` | Signed in | Sets cookies `pt_at` and `pt_rt` (data-model §1). Response has no body; tokens are never returned |
  | `401` | Bad credentials (generic) | Passes through the service's problem+json |
  | `429` | Rate limited | Passes through the service's problem+json |
  | `502` | Service unreachable | problem+json with `title: "Service unavailable"` |

## `POST /bff/auth/logout`

- **Calls**: `POST /api/auth/logout` with the current access token, refreshing first if needed.
  A failure there is ignored.
- **Response**: always `204`, and clears `pt_at` and `pt_rt` (`Max-Age=0`).

## `POST /bff/auth/session`

- **Purpose**: called right before the notification WebSocket (re)connects, so its handshake
  carries a `pt_at` the service accepts. The handshake goes through a rewrite and cannot refresh
  the token itself.
- **Guards**: the common `X-PT-Client` and same-origin `Origin` checks (it is a POST).
- **Behaviour**:
  1. `pt_at` missing: refresh from `pt_rt` (`POST /api/auth/refresh`); on success re-issue both
     cookies and answer `204` without further checks; with no `pt_rt` or a failed refresh, answer
     session-ended.
  2. `pt_at` present: its mere presence is not trusted (the service may have restarted with new
     keys, the user may be deactivated). The BFF probes `GET /api/auth/me` with it, using the same
     refresh-once-on-401 logic as `/bff/api` (re-issuing both cookies if it refreshed).
- **Responses**: `204` (`Cache-Control: no-store`) when the session is usable; `401` problem+json
  + `X-Session-Ended: 1` (cookies cleared) when it cannot be refreshed; `502` problem+json
  (`title: "Upstream unavailable"`) when the service cannot be reached or the probe fails for
  another reason — not a session problem, so the client just retries later.

## `GET /bff/hubs/notifications` (WebSocket)

- A Next.js `rewrites()` entry, not a route handler (route handlers cannot carry a WebSocket
  upgrade; the route-handler proxy first tried at `/bff/hubs/notifications/[[...rest]]` was
  removed). It is proxied unchanged to `{PT_API_BASE_URL}/hubs/notifications`, so the browser
  talks directly to the service hub through the web app's origin.
- Server event: `NotificationReceived` (one `Notification` payload).
- One socket per tab: WebSockets only, `skipNegotiation`, so the browser makes exactly one request.
- **Auth**: the service accepts the `pt_at` cookie as the bearer token on `/hubs/*` only, and only
  when `Origin` is in `Realtime:AllowedOrigins` (default: the origin of `Email:AppBaseUrl`).
  Tokens stay in httpOnly cookies.
- The service closes the socket when the access token expires. The client calls
  `/bff/auth/session` and reconnects. Failed starts and drops are retried in the background
  (0, 2, 5, 10, 30, 60 s, capped) and logged only as development warnings, never shown on the
  page; a session-ended answer stops retrying (research R19).
- Rewrites are fixed at build time, so `PT_API_BASE_URL` must be set for `next build`.

## `GET|POST|PUT|PATCH|DELETE /bff/api/{...path}`

**Forwarding**
- **Target**: `{PT_API_BASE_URL}/api/{path}?{original query}`.
- **Path validation**: segments must be non-empty and must not be `.` or `..`, or contain `/`,
  `\`, `%2F` or `%5C` after decoding. Otherwise the BFF returns `400`. The final URL's origin
  must equal `PT_API_BASE_URL`.
- **Headers forwarded**: `Accept`, `Content-Type`, and `Authorization: Bearer <pt_at>`. Nothing
  else: no incoming `Cookie`, `Authorization` or `Host`.
- **Header set**: `Accept-Language` = the site's language (`pt_locale` cookie, else the browser's
  `Accept-Language`, else `en`) — not the raw browser header — so the service writes emails in the
  language the user sees (2026-12-09). `POST /bff/auth/login` sends it too, so sign-in remembers it.
- **Fetch options**: `redirect: 'error'` and `cache: 'no-store'`.

**Token refresh**
1. If `pt_at` is missing and `pt_rt` is present, the BFF refreshes first (see below).
2. If the service answers `401` and `pt_rt` is present, the BFF refreshes once and retries the
   original request once.
3. To refresh, it calls `POST /api/auth/refresh { refreshToken }`.
   - On success it re-issues both cookies.
   - On failure it clears both cookies and answers `401` problem+json
     (`title: "Session ended"`) with header `X-Session-Ended: 1`.
4. If neither cookie is present, it answers `401` with `X-Session-Ended: 1` without calling the
   service.

**Response**: the service's status, `Content-Type`, `Location` (rewritten from `/api/…` to
`/bff/api/…`) and body are passed through unchanged. A network failure becomes `502`
problem+json.

**Public endpoints**: requests to the service's `security: []` endpoints (register, activate,
forgot/reset password, confirm-email) go through the same route. They are sent without
`Authorization` when there is no session. Those endpoints never trigger session-ended handling.

## Client error classification (consumed by `src/lib/api/client.ts`)

| Condition | Client type | UI behaviour (data-model §5) |
|---|---|---|
| 401 + `X-Session-Ended` | `SessionEnded` | Clear the cache; go to `/sign-in?next=…&reason=session-ended` |
| 400 with `errors` | `ValidationError(fields)` | Field errors |
| 403 | `Forbidden` | Inline permission message |
| 404 | `NotFound` | Not-found page (on load) or toast (on action) |
| 409 | `Conflict(detail, openTasks?)` | Conflict banner, "Load latest". `openTasks` (`[{ id, key, title }]`) is read from the RFC 9457 extension member of the same name when a member removal is refused; the remove dialog lists them |
| 429 | `RateLimited` | "Too many attempts, try again later" |
| 5xx / 502 / network | `Unavailable` | Error state with Retry, "Nothing was saved" |

## Test obligations (research R11)

The BFF must be tested for each of the following:
- the login cookie attributes;
- logout clearing the cookies;
- the missing-access-token refresh path;
- 401 → refresh → retry success;
- refresh failure → session-ended;
- the CSRF header check and the Origin check;
- each path-traversal rejection;
- `Location` rewriting;
- 502 on a network error;
- `/bff/auth/session`: refresh when `pt_at` is missing, the `/api/auth/me` probe with
  refresh-on-401, session-ended when refresh fails, 502 when the service is down, and the client
  guards (tests/unit/bff/session-route.test.ts).
