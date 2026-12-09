# Research: Project Tracker Web UI — Core Slice

Phase 0 decisions for [plan.md](./plan.md). Each item: Decision / Rationale / Alternatives.
Sources: the installed Next.js 16.5 docs (`POC-frontend/node_modules/next/dist/docs/`, per the
project's `AGENTS.md`), spec 002's contract and data model, and the backend's configuration.

## R1. Rendering and data flow

- **Decision**: App Router with server-rendered layouts and route shells. Interactive screens are
  client components that read and write data through a same-origin Backend-for-Frontend (R2),
  with TanStack Query (R4) managing server state. No Server Actions and no server-side data
  fetching in pages for this slice.
- **Rationale**: Nearly every screen is interactive (filters, inline status changes, comments,
  time entry, optimistic refresh after mutations). One client-side data path gives loading, error
  and empty states and cache invalidation in one place (FR-025). The Next 16 docs warn against
  relying on shared modules in Proxy and recommend Route Handlers for proxying with credentials,
  which matches R2.
- **Alternatives**: Server Components fetching with the session cookie and Server Actions for
  mutations. This was rejected for this slice because it splits error handling between two
  mechanisms, re-renders whole routes for small updates, and makes token refresh happen inside
  render. It can be revisited per page later; read-only pages could become server-rendered
  without contract changes.

## R2. Session and token handling (security)

- **Decision**: A BFF Route Handler stores the service's tokens in **httpOnly cookies** and adds
  the bearer token to service calls server-side. The browser never sees a token.
  - `POST /bff/auth/login` calls `/api/auth/login`. It sets `pt_at` (access token, `Max-Age` =
    `expiresIn` − 30 s) and `pt_rt` (refresh token, `Max-Age` = 7 days, the service's
    `Auth:RefreshTokenDays`). Both cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure`
    outside development.
  - `/bff/api/[...path]` forwards to `${PT_API_BASE_URL}/api/<path>` with the method, query, JSON
    body and `Authorization: Bearer <pt_at>`. Nothing else is forwarded: no incoming cookies or
    other headers. Redirects are disabled.
  - **Refresh**: refresh happens in two cases: `pt_at` is missing but `pt_rt` is present, or the
    service returns 401. The BFF calls `/api/auth/refresh` once, re-issues both cookies, and
    retries once. If refresh fails, it clears both cookies and returns
    `401 application/problem+json` with header `X-Session-Ended: 1`.
  - `POST /bff/auth/logout` calls `/api/auth/logout` (rotates the security stamp) and clears both
    cookies.
  - **CSRF**: every BFF request must carry the header `X-PT-Client: web`. A custom header cannot
    be sent cross-site without a CORS preflight, and the BFF answers no preflights. Mutating
    methods must also have an `Origin` equal to the app's own origin. `SameSite=Lax` is the
    second layer.
  - **Path safety**: the upstream origin is fixed by server configuration. The path is
    re-built from the catch-all segments, and segments containing `..`, `//`, `\` or an encoded
    slash are rejected (400). The upstream URL's origin is asserted before fetch. This is the
    Next docs' "make sure the request cannot reach another server" rule.
- **Rationale**: FR-006 forbids exposing session secrets. httpOnly cookies remove token theft by
  XSS, which `localStorage` would allow. The same-origin BFF means the service needs **no CORS
  change**. Silent refresh gives SC-003: the refresh window is 7 days and the access window is
  15 minutes. The service's refresh tokens are not single-use (they are validated against the
  security stamp), so concurrent refreshes from parallel requests are harmless.
- **Alternatives**:
  - Access token in memory plus refresh token in `localStorage`: rejected because it is
    XSS-exposed.
  - Encrypting both tokens into one session cookie with a server secret: unnecessary, because
    the tokens are already opaque and protected by the service, and httpOnly cookies are not
    readable by scripts. It can be added later with no contract change.
  - A third-party auth library (Auth.js etc.): heavier than needed for a single credentials
    provider whose tokens come from our own service.

## R3. Route protection

- **Decision**: `src/proxy.ts` (Next 16 renamed `middleware` to `proxy`) does an **optimistic
  check only**. On protected routes without a `pt_rt` cookie, it redirects to
  `/sign-in?next=<path+query>`. On `/sign-in` and `/register` with a `pt_rt` cookie, it
  redirects to `/dashboard`. The matcher excludes `_next`, static files, images and `/bff`. Real
  enforcement stays with the service; a refused refresh is handled by the BFF and client (R2,
  R4).
- **Rationale**: This follows the docs' "Optimistic checks with Proxy" guidance: read the cookie
  and never call the backend from Proxy. It gives FR-004 deep-link return, including email links
  to `/tasks/<id>`.
- **Alternatives**: Auth checks only in client layouts. Rejected because protected shells would
  flash before redirecting.
- `next` values are accepted only if they start with a single `/` and are not `//...`, which
  prevents an open redirect.

## R4. Server state, caching and session-ended handling

- **Decision**: `@tanstack/react-query` v5, **required by the user** (2026-12-05) for every
  integration with the service. No screen calls the API client directly. Every read is a
  `useQuery` and every write is a `useMutation` inside a feature hook (`src/features/*/hooks.ts`).
  - Setup follows the official React quick start: a `QueryClient` created once per browser
    session with `useState(() => new QueryClient(...))` inside a `'use client'` `Providers`
    component, wrapped in `QueryClientProvider`. `@tanstack/react-query-devtools` is shown in
    development only.
  - One `QueryClient` per browser session, with `staleTime` 30 s and `retry` 1, and no retry for
    4xx responses.
  - Query keys follow a single factory (`qk.projects.list(filters)`, `qk.tasks.detail(id)`, …).
    Mutations invalidate the affected keys (see data-model.md §Cache map).
  - A global `QueryCache`/`MutationCache` `onError` reacts to `X-Session-Ended`: it clears the
    cache and navigates to `/sign-in?next=…&reason=session-ended`.
- **Rationale**: Built-in loading, error and refetch states (FR-025), deduplication, and targeted
  invalidation, so a logged time entry updates the task without a full reload (US5 AS1). Next's
  bundled docs include a TanStack Query guide (`guides/client-side-data-fetching/tanstack-query.md`).
- **Alternatives**: SWR, which has weaker mutation and invalidation ergonomics for a CRUD-heavy
  app, or hand-written `useEffect` fetching, which repeats state handling on every screen.

## R5. Typed API client

- **Decision**:
  - Generate TypeScript types from the spec 002 contract with **openapi-typescript**:
    `npm run api:types` writes `src/lib/api/schema.d.ts` from
    `../POC-backend/specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml`.
  - Call the API through **openapi-fetch** with `baseUrl: '/bff'` and the `X-PT-Client` header.
  - A thin wrapper turns non-2xx results into a typed `ApiError` (status, Problem Details, field
    errors, session-ended flag).
- **Rationale**: This is contract-first, as Constitution II requires. A contract change surfaces
  as a type error. openapi-fetch is about 6 kB and adds no runtime schema.
- **Alternatives**:
  - Hand-written types: they drift from the contract.
  - orval or openapi-generator clients: heavier, with generated hooks we would not use, and less
    control over error mapping.

## R6. Forms and validation

- **Decision**: **react-hook-form** with **zod** schemas through `@hookform/resolvers`.
  - The schemas mirror the contract's field rules: lengths, key pattern
    `^[A-Za-z][A-Za-z0-9]{1,9}$`, duration 1–1,440, a work date no later than the UTC date, and
    password rules.
  - Service `400` errors (`errors` map with camelCase keys) go to `setError(field)`. Unknown keys
    and errors not tied to a field go to a form-level alert.
  - Entered values are always kept (FR-026).
- **Rationale**: Uncontrolled inputs keep large forms fast. Shared schemas give consistent
  messages. The field-key mapping is 1:1 because the service already uses the request's field
  names.
- **Password rules**: the client mirrors the service's ASP.NET Identity rules as guidance only;
  the service's 400 is authoritative. Confirmed in `IdentitySetup.cs`:
  - `RequiredLength = 8` is set explicitly;
  - the other Identity defaults stay on: an uppercase letter, a lowercase letter, a digit, a
    non-alphanumeric character, and at least 1 unique character.
- **Alternatives**: Formik, which is heavier and slower on large forms, or React 19
  `useActionState` with Server Actions, which conflicts with R1.

## R7. Role-aware UI (show only allowed actions)

- **Decision**: Pure functions in `src/lib/permissions.ts` derive capabilities from:
  - `me` (`/api/auth/me`: id, role),
  - the project (`projectManager.id`, `isArchived`, `status`),
  - the project's teams (`teamLeader.id`) and the task (`assignee`, `teamId`).

  A mirrored `TASK_TRANSITIONS` table and `PROJECT_TRANSITIONS` rules come from spec 002
  data-model.md. Comment actions use the service's `canEdit`. The UI hides actions it cannot
  offer. Every service refusal is still handled (FR-028).
- **Rationale**: The service exposes no "allowed actions" endpoint, and the rules are small and
  documented. Keeping them pure and unit-tested makes drift visible.
- **Alternatives**: Adding capability flags to service responses would be the most robust, but it
  is a backend change, which is out of scope. It is recorded as a follow-up.

## R8. URLs, routes and email links

- **Decision**: Use route groups `(public)` (auth pages, no shell) and `(app)` (signed-in shell).
  - Public routes: `/sign-in`, `/register`, `/activate`, `/forgot-password`,
    `/reset-password`, `/confirm-email`.
  - App routes: `/dashboard`, `/projects`, `/projects/new`, `/projects/[projectId]`,
    `/projects/[projectId]/tasks/new`, `/tasks/[taskId]`, `/tasks/[taskId]/edit`, `/my/tasks`,
    `/my/available`, `/my/time`. Added later: `/admin/users`, `/profile` and, on 2026-12-07,
    `/teams/[teamId]` (the project page gains a `teams` tab).
  - `/` redirects to `/dashboard`.
  - List filters live in `searchParams` (FR-013).
  - Full map: [contracts/ui-routes.md](./contracts/ui-routes.md).
- **Email links**: the service builds links from `Email:AppBaseUrl` + `activate`,
  `reset-password`, `confirm-email`, `projects/{id}` and `tasks/{id}`. All of these are served
  by the routes above. `/activate` handles both activation and invitation links, because the
  service uses `activate?email&token` for both (`UserService.cs`). It calls `/api/auth/activate`.
- **Rationale**: The routes match the paths the service already emits, so no backend code
  changes.
- **Config change** (configuration only):
  - Local runs set `Email__AppBaseUrl=http://localhost:3000` (now also in
    `appsettings.Development.json`). The default in `appsettings.json`,
    `http://localhost:5112`, is the service itself.
  - No CORS change is needed (R2).

## R9. Charts and dashboard

- **Decision**:
  - Keep `react-apexcharts` (already installed, ApexCharts 3), loaded with `next/dynamic`
    (`ssr: false`), and render the service's `ChartData` (`labels`, `series[]`) as-is without
    recalculating (FR-023).
  - Chart colours come from one validated palette that works in light and dark mode, per the
    `dataviz` skill, applied at implementation time.
  - Charts with no data render the empty state, not an empty chart.
  - *Amended 2026-12-07*: the "tasks over time" chart (and its service endpoint) was removed. The
    chart endpoints are `projects-by-status`, `tasks-by-status`, `tasks-by-priority`, `workload`,
    `effort`, `overdue-by-project` (manager scopes) and `tasks-by-status`, `tasks-by-priority`,
    `time-summary` (Member scope). Every chart has category and value axis titles
    (`dashboard.charts.<key>.categoryAxis` / `.valueAxis`). The status charts colour each bar with
    its status colour (R21). Only the value axis is number-formatted: on the horizontal Workload
    chart ApexCharts swaps the axes, and formatting the category (people) axis as numbers printed
    "NaN".
- **Rationale**: Reusing the existing chart dependency avoids adding another.
- **Alternatives**: Recharts or visx, which would mean a migration with no user-visible benefit
  in this slice.

## R10. Dependencies: remove, keep, add

- **Remove**: `@tanstack/react-table` (lists are paged and sorted by the service, so plain
  semantic tables suffice) and `react-calendar` (native `<input type="date">` with `max`).
  `tailwindcss-rtl` is also removed even though Arabic is now in scope: Tailwind 3.4 has
  built-in `rtl:`/`ltr:` variants and logical utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`,
  `start-*`, `end-*`, `text-start`), which cover everything the plugin did (R16).
- **Keep**: next, react, react-dom, react-icons, apexcharts, react-apexcharts, tailwindcss, and
  the lint and format tooling.
- **Add (runtime)**: `@tanstack/react-query`, `openapi-fetch`, `react-hook-form`, `zod`,
  `@hookform/resolvers`, `zustand` (R14), `next-intl` (R15) and
  `@fontsource-variable/noto-sans-arabic` (R17).
- **Added later (2026-12-07)**: `primereact` 10 and `primeicons` 8 (R18), and
  `@microsoft/signalr` 11 (R19). Lists are still paged and sorted by the service; the table
  component replaces the plain semantic tables.
- **Add (dev)**: `openapi-typescript`, `vitest`, `@vitejs/plugin-react`, `vite-tsconfig-paths`,
  `jsdom`, `@testing-library/react`, `@testing-library/user-event`,
  `@testing-library/jest-dom`, `msw`, `@playwright/test`, `@tanstack/react-query-devtools`.
- **TypeScript**: turn on `strict: true` once the template code is deleted. All new code is
  written for strict mode.
- **Versions** (latest on 2026-12-05):

  | Package | Version |
  |---|---|
  | @tanstack/react-query | 5.108 |
  | react-hook-form | 7.92 |
  | zod | 4.6 |
  | @hookform/resolvers | 7.0 |
  | openapi-fetch | 0.17 |
  | openapi-typescript | 7.13 |
  | vitest | 5.1 |
  | msw | 3.0 |
  | @playwright/test | 1.65 |
  | zustand | 5.1 |
  | next-intl | 4.16 (peer: next ≤ 16, react 19) |
  | @tanstack/react-query-devtools | 5.108 |
  | @fontsource-variable/noto-sans-arabic | 5.3 |

  All declare React 19 support.

## R11. Testing strategy (Constitution III applied to the web client)

- **Decision**: Test-first at three levels.
  1. **Unit** (Vitest): `permissions.ts`, the transition tables, duration parsing and
     formatting, the UTC-today rule, the `next` redirect sanitiser, Problem-Details-to-field
     mapping, and the BFF path sanitiser.
  2. **Component and flow** (Vitest + Testing Library + jsdom + **MSW**, using contract-typed
     handlers): one suite per user story. It covers role visibility for each role, loading,
     empty and error states, field errors from a 400, conflict (409), and session ended (401 +
     `X-Session-Ended`).
  3. **End-to-end** (Playwright, Chromium): runs against the real service and web app started
     by the quickstart. Coverage:
     - one happy path per story;
     - the activation/reset flows, reading links from `App_Data/mail/*.eml`;
     - a 360 px viewport pass and a dark-mode pass (SC-007);
     - an **Arabic/RTL pass** over every route: `dir="rtl"`, no horizontal overflow, mirrored
       navigation, and no untranslated English UI strings (SC-010, SC-011);
     - a language switch that keeps form input (SC-012).
  - **i18n unit tests**: message-catalogue parity (same keys and ICU arguments in `ar` and
    `en`, no empty values), the locale resolver (cookie, then `Accept-Language`, then `en`),
    and the formatters with Western digits.
  - **Flow tests** run each story in English, and the role-visibility and form-error cases also
    in Arabic.
  - **Zustand stores**: unit-tested through their vanilla `createStore` API (actions,
    persistence keys, session-ended de-duplication).
  - **BFF route handlers**: unit-tested with a mocked `fetch` covering cookie set and clear,
    refresh-then-retry, the CSRF header and Origin checks, and path rejection.
- **Done** means `npm run typecheck`, `npm run lint`, `npm test` (unit + component) and
  `npm run e2e` are green, and the backend's `dotnet test` is still green. The service code is
  unchanged.
- **Alternatives**: Jest, which is slower and needs extra ESM configuration with Next 16, or
  Cypress, which is heavier and whose component testing is weaker for this stack.

## R12. Dates and time

- **Decision**:
  - Display uses `Intl.DateTimeFormat` with the **selected language** and the browser's time
    zone (FR-032). The format locales are `en` and `ar-u-nu-latn` (Arabic with Western
    digits; spec Assumptions).
  - `YYYY-MM-DD` dates from the service are treated as calendar dates and never shifted by time
    zone.
  - The log-time date picker's `max` and default are the **UTC** date,
    `new Date().toISOString().slice(0, 10)`, matching the service's future-date rule (spec
    Edge Cases).
  - Durations are entered as `h` + `m` fields and converted to whole minutes.
  - No date library.
- **Rationale**: These are small, testable helpers that avoid a dependency.

## R13. Template removal

- **Decision**: Delete:
  - the demo routes `app/admin/**` and `app/rtl/**`;
  - the demo components under `components/admin`, `components/rtl` and `widget`;
  - the demo calendar, table data in `src/variables/**`, demo images in `public/img/{nfts,
    profile, avatars}`, and `routes.tsx`'s demo entries;
  - the `RtlProvider` remnants already removed in step 2.

  Keep and adapt:
  - the Tailwind theme tokens, fonts, `Card`, the Navbar and Sidebar (rewired to the new
    navigation), the dark-mode toggle and the auth layout illustration (if not
    template-branded);
  - `Fonts.tsx`.

  The existing `/auth/sign-in` path becomes `/sign-in`, and `/auth/*` redirects to it.
- **Rationale**: SC-009 and FR-001 require that no demo content stays reachable.

## R14. Client state with Zustand (user requirement)

- **Decision**: Use `zustand` v5, **required by the user** (2026-12-05), for **client-only UI
  state**. Ownership is strict, and no state lives in two places:

  | State | Owner |
  |---|---|
  | Data from the service (me, projects, tasks, comments, time logs, dashboard) | **TanStack Query only** (R4). Never copied into Zustand |
  | Shareable view state (filters, tabs, paging) | **URL searchParams** (FR-013, data-model §6) |
  | Form input | **react-hook-form** (R6) |
  | Current language | the `pt_locale` cookie, read by the server (R15); the store only exposes the `setLocale` action |
  | UI preferences and cross-component UI state | **Zustand** |

  Stores, each a vanilla store with typed state and actions (`src/stores/`):
  - `ui-store`:
    - `theme` (`light` | `dark` | `system`) and `sidebarCollapsed`, persisted to
      `localStorage` key `pt-ui` with the `persist` middleware;
    - `mobileNavOpen`, not persisted;
    - actions `setTheme`, `toggleSidebar`, `setMobileNav`, and `setLocale`, which writes the
      cookie, updates `<html lang dir>` immediately and calls `router.refresh()`.
  - `toast-store`: the notification queue, with `push`, `dismiss` and auto-expiry. It
    replaces any per-page toast state.
  - `session-store`: `status` (`active` | `ending` | `ended`). This de-duplicates the
    session-ended redirect, so parallel 401 + `X-Session-Ended` responses trigger one redirect.
    `reset()` runs after sign-in.
- **Next.js integration**: follow the Zustand docs' Next.js guidance. Stores are created per
  request with `createStore` and provided through React context in a `StoreProvider` (using
  `useRef` or `useState` for one instance), and read through typed hooks (`useUiStore(selector)`).
  This means no module-level store is shared between server requests during SSR. Persisted
  slices rehydrate on the client. A tiny inline script in `<head>` applies the persisted theme
  class before the first paint, to avoid a flash. Because `persist` writes on every `set()`, the
  `ui` store ignores storage writes until rehydration has finished; otherwise a `set()` made before
  `StoreProvider` rehydrates (for example `MobileNav` closing itself on mount) would overwrite the
  saved preferences with the defaults.
- **Rationale**: Zustand is small, needs no boilerplate, and its selector-based subscriptions
  avoid re-rendering the shell. The strict ownership table prevents the common bug where server
  data is copied into a client store and goes stale.
- **Alternatives**: React context plus `useReducer`, which re-renders all consumers and needs
  more boilerplate; Redux Toolkit, which is heavier than this amount of UI state needs; Jotai,
  which would also work, but the user asked for Zustand.

## R15. Internationalisation: Arabic and English (user requirement)

- **Decision**: Use `next-intl` v4 in **"without i18n routing"** mode:
  - **Language source**: the locale comes from the `pt_locale` cookie (`ar` | `en`). If the
    cookie is absent, it comes from the `Accept-Language` header (FR-035). Otherwise it is `en`.
  - **No URL prefixes**: addresses are the same in both languages (FR-037), so the service's
    email links (`/activate`, `/tasks/{id}` …) and bookmarks keep working.
  - **Wiring**:
    - `src/i18n/request.ts` (`getRequestConfig`) resolves the locale and loads
      `messages/{locale}.json`.
    - next.config.js is wrapped with `next-intl/plugin`.
    - The root layout renders `<html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>` and
      `NextIntlClientProvider`.
    - Client components use `useTranslations` and `useFormatter`.
  - **Switching**: the switcher writes the cookie (1-year `Max-Age`, `SameSite=Lax`, not
    httpOnly so the client can set it) and calls `router.refresh()`. React client state, including
    react-hook-form input and open dialogs, survives a refresh, which satisfies FR-034 and
    SC-012. `proxy.ts` never redirects for language.
  - **Messages**: `messages/en.json` and `messages/ar.json`, with namespaces `common`, `nav`,
    `auth`, `projects`, `tasks`, `myWork`, `time`, `dashboard`, `errors`, `validation`
    and `enums` (later also `teams`, `notifications`, `users` and `profile`; the error-boundary
    texts live in `errors.errorPage`). The `enums` namespace covers role, project status, task status, priority and
    history kind, and chart labels whose values are enum names. ICU plurals and arguments are
    used, for example `{count, plural, …}`.
  - **Type safety**: `en.json` is the source of truth. A unit test asserts that `ar.json` has
    exactly the same keys, no empty values, and the same ICU arguments.
  - **Validation messages**: zod schemas emit **message keys** (`validation.required`,
    `validation.maxLength` with params), and `Field` translates them. The schemas therefore
    stay language-neutral and are created once.
  - **Service messages (FR-038)**: Problem Details text from the service is English.
    - Field errors are shown as `errors.field.<field>.<hint>` when a known mapping exists (for
      example a duplicate project key, or `workDate` in the future). Otherwise the generic
      `errors.field.invalid` is used.
    - Form and page errors use the per-kind generic messages (`errors.forbidden`,
      `errors.conflict`, …).
    - In English, the service's own `detail` text may be shown under the generic message. In
      Arabic it is not shown.
- **Rationale**: next-intl is the most widely used App Router i18n library and supports Server
  and Client Components and ICU messages. Routing without a URL prefix is a documented mode, and
  it is the only option that keeps the service's existing email links valid without a backend
  change.
- **Alternatives**:
  - Locale-prefixed routes (`/ar/...`): break the email links and need redirects.
  - `react-i18next`: more manual SSR wiring with the App Router.
  - Hand-rolled dictionaries: no ICU plurals or formatting.

## R16. Right-to-left layout

- **Decision**:
  - **Direction**: `dir` is set on `<html>` server-side (R15), so the first paint is already in
    the right direction.
  - **Logical utilities**: all spacing and positioning use Tailwind's logical utilities
    (`ms/me/ps/pe/start/end`, `text-start/end`, `rounded-s/e`, `border-s/e`). An ESLint rule
    (`no-restricted-syntax` on `className` literals) **forbids** the physical classes `ml-`,
    `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`, `rounded-l/r` and
    `border-l/r`, with an escape comment for real exceptions.
  - **Icons**: directional icons (chevrons, arrows, "back", pagination next/previous) get
    `rtl:-scale-x-100`. Non-directional icons are left alone.
  - **Mixed text**: user-entered and mixed-direction text (task keys, emails, names, labels,
    durations) is wrapped in `<bdi>` or given `dir="auto"`. Keys and emails use `dir="ltr"` so
    `WEB-1` and addresses never reorder (FR-036).
  - **Inputs**: email, URL and number inputs use `dir="ltr"`. The date input follows the page.
  - **Charts (ApexCharts 3 has no RTL mode)**: in RTL, the category order of bar and line charts
    is reversed and the y-axis uses `opposite: true`. Legend and tooltip text alignment follow
    the page direction through CSS. Titles and labels come from translated messages.
  - **Drawers and dialogs**: the mobile navigation drawer opens from the inline-start side
    (`start-0`). Toasts anchor to inline-end.
- **Rationale**: Logical properties make one stylesheet correct in both directions, and the lint
  rule keeps physical classes from creeping back in.
- **Alternatives**: `tailwindcss-rtl`, which is redundant since Tailwind 3.3, or maintaining two
  stylesheets.

## R17. Fonts

- **Decision**:
  - Keep the theme's DM Sans for Latin text.
  - Add **Noto Sans Arabic**, self-hosted through `@fontsource-variable/noto-sans-arabic`, so no
    network access is needed at build or run time.
  - Font stack: `font-sans: 'DM Sans', 'Noto Sans Arabic Variable', system-ui, sans-serif`, and
    `:lang(ar)` puts Noto Sans Arabic first.
  - Remove the template's unused Poppins and the `console.log` in `src/Fonts.tsx`, replacing
    `Fonts.tsx` with plain CSS `@font-face` imports.
- **Rationale**: DM Sans has no Arabic glyphs. Noto Sans Arabic pairs well with it and is
  OFL-licensed (add it to THIRD-PARTY-NOTICES.md).

## R18. Shared table and pager: PrimeReact 10, unstyled (2026-12-07)

- **Decision**: Use **PrimeReact 10** (MIT) in **unstyled** mode with pass-through (`pt`) Tailwind
  classes for the shared building blocks only:
  - `components/ui/DataTable.tsx` wraps PrimeReact `DataTable`/`Column`: typed columns (`id`,
    `header`, `cell`, `align`, `sortable`, `srOnlyHeader`), `dataKey`, an accessible `label`,
    optional `dense` rows, server-side sort (header click cycles ascending → descending → none,
    with `aria-sort`) and optional server-side `pagination`. Wide tables scroll horizontally.
  - `components/ui/Pagination.tsx` wraps PrimeReact `Paginator`: "Page X of Y", Previous/Next
    (chevrons mirrored in RTL), up to 5 numbered page links (hidden below `sm`, `aria-current` on
    the current page); it renders nothing when there is only one page.
  - `StatusBadge` uses `Tag` and `StatusDistribution` uses `MeterGroup` (R21).
  They replaced the hand-made tables and pagers in the project list, project tasks, my tasks,
  available tasks, my time, users and the team member table. Lists request 10 rows per page.
- **Rationale**: One component gives every list the same sorting, paging and accessibility. MIT
  licence, React 19 support, and unstyled mode keeps the app's own tokens, dark mode and logical
  (RTL-safe) utilities, so nothing looks like a third-party theme.
- **Alternatives**: Keeping hand-made tables (they had drifted apart per screen); PrimeReact with
  a styled theme (clashes with the Tailwind tokens and dark mode); `@tanstack/react-table`
  (headless, so pager and markup would still be hand-built; removed in R10).

## R19. Real-time notifications: SignalR over a same-origin rewrite with cookie auth (2026-12-07)

- **Decision**: The `NotificationBell` in the app header uses `@microsoft/signalr`:
  - **One socket per tab**, shared by all subscribers and reference-counted with a 1 s grace
    period (React StrictMode double mounts reuse it). WebSockets only with `skipNegotiation`, so
    the browser makes exactly one long-lived request.
  - **Path**: `/bff/hubs/notifications`, a Next.js `rewrites()` entry to
    `{PT_API_BASE_URL}/hubs/notifications`, so the socket goes straight to the service hub. A BFF
    route handler proxy was tried first and removed: route handlers cannot carry a WebSocket
    upgrade. Rewrites are fixed at build time, so `PT_API_BASE_URL` must be set for `next build`.
  - **Auth**: the handshake carries the httpOnly `pt_at` cookie, which the service accepts as the
    bearer token on `/hubs/*` only and only from an allowed `Origin` (`Realtime:AllowedOrigins`,
    default the origin of `Email:AppBaseUrl`). No token reaches scripts or the URL.
  - **Session**: before every connect and reconnect, `accessTokenFactory` calls
    `POST /bff/auth/session`, which validates `pt_at` against `/api/auth/me` and refreshes it when
    missing or rejected. A session-ended answer stops reconnecting; the unread-count query then
    gets the same 401 and the normal session-ended flow signs the user out.
  - **Failures**: automatic reconnect with delays 0, 2, 5, 10, 30, 60 s (capped, never giving up)
    plus a restart loop when `start()` fails ("Failed to start the connection") or the socket
    closes. SignalR logging goes through a custom logger that only emits `console.warn` in
    development, so expected failures never surface as page errors.
  - **On a push** (`NotificationReceived`): invalidate the inbox and the related task/project
    caches (data-model §7) and show an info toast. On (re)connect, refetch the inbox to catch up.
    The unread count also polls every 5 minutes in case the socket is down.
  - **Live comments** (added 2026-12-07, FR-048): `watchTask(taskId, onChanged)` in
    connection.ts, used by `useTaskComments`. The first view of a task joins the service group
    (`WatchTask`), the last one leaves it (`UnwatchTask`); a per-connection "joined" set, emptied
    when a connection starts or reconnects, makes each join happen exactly once. On
    `CommentsChanged(taskId)` the thread's query (`qk.taskCommentsAll`) is invalidated; after a
    reconnect every watched task is joined again (groups belong to one connection) and refetched.
    The push has no content, so each viewer's refetch carries their own `canEdit` flags. Tests run
    against a fake `@microsoft/signalr` (tests/signalr.ts) so the real connection code is covered.
- **Rationale**: Keeps FR-006 (no tokens in scripts) without a CORS change, and avoids polling
  load. A rewrite is the only Next.js mechanism that proxies a WebSocket upgrade.
- **Alternatives**: Access token in the query string (exposes the token in logs); a custom Node
  server to proxy upgrades (gives up `next start`); polling only (laggy, more requests);
  Server-Sent Events through a route handler (holds a server function open per tab).

## R20. Error boundaries (2026-12-07)

- **Decision**: `app/(app)/error.tsx` and `app/(public)/error.tsx` render the shared
  `components/errors/ErrorFallback.tsx`: a translated "Something went wrong" heading and body
  (`errors.errorPage`), the error `digest` as a reference when present, "Try again" (the
  boundary's retry) and "Go to the dashboard". In the `(app)` group the shell (navigation, bell,
  user menu) stays usable. `app/global-error.tsx` replaces the root layout, so it has no intl
  provider: its text is fixed and bilingual (English and Arabic). Errors are logged with
  `console.error`; raw error text is never rendered.
- **Rationale**: FR-039 and SC-005 ("no raw error codes or blank page") also for render-time
  errors that `QueryState` cannot catch.
- **Alternatives**: A single root boundary (would drop the shell for every error); a
  third-party error-boundary package (Next's file convention already covers it).

## R21. Status theme and validated palette (2026-12-07)

- **Decision**: With the service's five-status task workflow (New, ToDo, Active, Resolved,
  Closed), statuses are no longer grouped. `src/lib/status-theme.ts` is the single source of each
  status's colour (light and dark) and icon (data-model §4 "Status look"); the root layout emits
  them as CSS variables for `:root` and `html.dark`, and charts take the hex for the current mode.
  - **Palette**: New violet `#6a4ce2`/`#9887ef`, ToDo orange `#f47230`/`#e76624`, Active blue
    `#257de0`/`#338ced`, Resolved green `#008a17`/`#0aac23`, Closed magenta `#d6457f`/`#e24d8b`.
    Checked with the `dataviz` skill's palette validator, in workflow order (neighbours touch in
    the distribution bar), against the light card `#ffffff` and dark card `#111c44`: lightness
    band, chroma floor, colour-blind and normal-vision separation pass in both modes. Light ToDo
    orange is below 3:1 on white, which the rules allow only with visible labels or a table view;
    every status view has both.
  - Project statuses reuse the task look for New, Active, Resolved and Closed; OnHold amber
    `#b07800`/`#d28e05`, Archived gray `#6b7280`/`#9ca3af`.
  - `StatusBadge` (PrimeReact `Tag`, unstyled): icon in the status colour, a 14% tint background
    and 45% border, the translated name in the normal text colour — never colour alone.
  - `StatusDistribution` (PrimeReact `MeterGroup`, unstyled): one bar of status-coloured segments
    in workflow order (sized by count), with a legend giving icon, name, count and share for every
    status. It replaces the old grouped breakdown (which showed Blocked separately) on the
    dashboard Tasks card and the project overview.
- **Rationale**: A status looks the same on every page, light and dark, and remains readable
  without colour (FR-031, FR-046).
- **Alternatives**: Per-component colour maps (drift); the generic chart palette for statuses
  (status colours would change with series order).

## R23. Comment mentions editor (2026-12-09)

- **Decision**: A plain `<textarea>` with the WAI-ARIA combobox pattern (`MentionTextarea`), not a
  rich-text editor. `mentionQueryAt` finds the `@query` at the caret; `matchPeople` ranks names
  (starts with > word starts with > contains, max 6). Picking inserts `@Name ` and records
  name → id; on submit `toStoredContent` converts intact `@Name`s (longest names first, not followed
  by a letter or digit) to `@[Name](id)`; editing an existing comment starts from `toEditorText`.
  The thread renders `parseMentions` segments, mentions as chips. Names are made markup-safe
  (`mentionName`).
- **Rationale**: no new dependency; the textarea keeps native keyboard, IME and right-to-left
  behaviour; the stored format is the service's (spec 002 R26).
- **Alternatives**: a rich-text/mention library (large, harder to make RTL and accessible);
  storing the raw `@Name` (ambiguous, the service could not notify).

## R24. Language sent to the service and localized notifications (2026-12-09)

- **Decision**: `siteLanguage()` in `src/lib/bff/upstream.ts` resolves the site's language (cookie
  → `Accept-Language` → `en`) and the BFF sets it as `Accept-Language` on every forwarded call and
  on sign-in. `LanguageSwitcher remember` (signed-in shell) also fires
  `PUT /api/users/me/language` without awaiting it. Notifications are rendered by
  `useNotificationText` from `notifications.types.{type}` ICU messages plus `data`, with an English
  fallback; the bell and the real-time toast both use it.
- **Rationale**: the service needs the user's language for emails sent while they are away; the
  site language (not the browser's) is what the user actually reads. Building sentences on the
  client keeps translations in one catalogue and lets one stored notification be read in either
  language.
- **Alternatives**: forwarding the browser's `Accept-Language` (may differ from the chosen site
  language); asking the service for translated notification text (duplicates the catalogue on the
  server).

## R22. Assignee and team-member pickers (2026-12-07)

- **Decision**: Admins and the project's PM pick assignees, team members and team leaders from
  `GET /api/users/assignable` (active non-Admin users; query key `['users', 'assignable']`, 60 s
  stale time); the service adds someone outside the project to it. Until that list loads, the
  project's members stand in. Team Leaders pick from their team's members (assignees) or the
  project's members (team members). The client removes Admins and, for team membership and
  leaders, anyone already on another team of the project (one team per project). Removing a team
  member is Admin/PM-only; the service's 409 may carry an `openTasks` extension member, which
  `ApiError` exposes and the dialog lists before offering `?openTasks=unassign`.
- **Rationale**: Mirrors the service rules so the UI only offers choices the service accepts
  (FR-028); the service stays authoritative.
- **Alternatives**: Listing only project members (cannot staff a project from the UI); listing all
  users with `/api/users` (Admin-only endpoint).

## Follow-ups (not in this slice)

- **Service**: save the chosen language to the user's profile (`preferredLanguage` already exists
  in spec 002), and apply it at sign-in on new browsers. This depends on the profile screen in
  the second pass.
- **Service**: Arabic email templates, and localized Problem Details (`Accept-Language`) so
  field-specific service messages can be shown in Arabic instead of generic ones.


- **Constitution**: add a "Web client" section (MINOR bump) that records the Next.js stack and
  the web test levels from R11. This plan justifies the deviation in Complexity Tracking until
  then.
- **Service**: per-resource capability flags (R7), so the UI does not mirror authorization
  rules.
- **Service**: remove or redirect the superseded `wwwroot/login.html`, `register.html` and
  `activate.html` once the web app is the default `AppBaseUrl`.
