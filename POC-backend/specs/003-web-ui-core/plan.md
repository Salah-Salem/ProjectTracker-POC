# Implementation Plan: Project Tracker Web UI — Core Slice

**Branch**: `003-web-ui-core` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-web-ui-core/spec.md`

## Summary

This feature replaces the template demo pages in `POC-frontend` with the first real Project
Tracker screens:
- sign-in, session, and account-access pages;
- projects;
- tasks (list, detail, workflow, assignment, comments, history);
- my tasks and available tasks;
- time logging;
- a role-aware dashboard.

The screens consume the unchanged spec 002 service.

*Amended 2026-12-07* (spec Clarifications): team management (project Teams tab and
`/teams/[teamId]`), a real-time notification bell, error boundaries, a shared PrimeReact-based
table and pager, the five-status task workflow with one status theme, and the profile photo rules
were added after the core slice. Those changes came with service changes made under spec 002.

Technical approach:
- **Framework and data**: Next.js 16 App Router. Every service integration goes through
  **TanStack Query** (user requirement): queries and mutations live in per-feature hooks over a
  contract-typed client generated from the spec 002 OpenAPI contract.
- **Client state**: **Zustand** (user requirement) holds client-only UI state (theme, sidebar,
  mobile navigation, toasts, session-ended de-duplication). Stores are created per request and
  provided through context, following the Zustand Next.js guidance. Server data stays in
  TanStack Query and filters stay in the URL.
- **Languages**: Arabic (right-to-left) and English (left-to-right) through **next-intl**
  without URL prefixes. The language comes from a cookie or `Accept-Language`, and
  `<html lang dir>` is rendered by the server. Tailwind logical utilities and `rtl:` variants
  handle the layout, and Noto Sans Arabic is self-hosted.
- **Session handling**: a same-origin BFF Route Handler keeps the service's access and refresh
  tokens in httpOnly cookies and refreshes them silently. `proxy.ts` does optimistic redirects
  to sign-in.
- **Forms**: react-hook-form + zod, with service Problem Details mapped to fields.
- **UI components** (added 2026-12-07): PrimeReact 10 (MIT) in **unstyled** mode with
  pass-through Tailwind classes for the shared `DataTable`, `Pagination`, `StatusBadge` (Tag) and
  `StatusDistribution` (MeterGroup); research R18. Status colours and icons come from one theme
  (`lib/status-theme.ts`, R21).
- **Real-time** (added 2026-12-07): `@microsoft/signalr` opens one WebSocket per tab to the
  service's notification hub through a same-origin Next.js rewrite, authenticated by the httpOnly
  `pt_at` cookie (R19).
- **Error boundaries** (added 2026-12-07): `error.tsx` per route group plus `global-error.tsx`
  (R20).
- **Permissions**: role-aware actions come from pure permission and workflow tables mirrored from
  spec 002. The service stays authoritative.
- **Tests**: written test-first, as Vitest unit and MSW component/flow suites plus Playwright e2e
  tests against the real service.

## Technical Context

**Language/Version**: TypeScript 5.9 (switching to `strict: true`) on Node.js 22+ (tested with
24); React 19.3; Next.js 16.5 (Turbopack)

**Primary Dependencies**:
- **Kept**: next, react, react-dom, tailwindcss 3.4, react-icons, apexcharts 3 +
  react-apexcharts 1.5.
- **Added at runtime**:
  - @tanstack/react-query 5 (all service integration)
  - zustand 5 (client UI state)
  - next-intl 4 (Arabic and English)
  - @fontsource-variable/noto-sans-arabic 5
  - openapi-fetch 0.17
  - react-hook-form 7
  - zod 4
  - @hookform/resolvers 7
- **Added after the core slice (2026-12-07)**:
  - primereact 10.9 (MIT; unstyled DataTable, Paginator, Tag, MeterGroup; R18) and primeicons 8
    (installed alongside; icons still come from react-icons)
  - @microsoft/signalr 11 (notification WebSocket; R19)
- **Removed**: @tanstack/react-table, react-calendar, tailwindcss-rtl.

Research R10 has the details.

**Storage**: None in the app. The session lives in two httpOnly cookies and the language in the
`pt_locale` cookie (data-model §1). UI preferences are kept in `localStorage` `pt-ui` through
Zustand persist (data-model §9). All business data comes from the service.

**Testing**:
- Vitest 5 + @testing-library/react + user-event + jest-dom + jsdom, with MSW 3 for
  component/flow tests.
- Vitest with mocked `fetch` for the BFF handlers.
- Playwright 1.65 (Chromium) for e2e against the running service.
- The type generator is openapi-typescript 7.

**Target Platform**: Current desktop and mobile browsers. The web app runs under `next start`
(Node), because the BFF needs a server runtime; static export is not possible.

**Project Type**: Web application. The existing `POC-frontend` app consumes the existing
`POC-backend` service.

**Performance Goals**:
- First meaningful content ≤ 2 s on every page.
- In-page actions confirm within ≤ 1 s against the spec 002 baseline (SC-006).
- No page fetches more than one page of a list.

**Constraints**:
- No backend code changes for the core slice. The only config change is `Email:AppBaseUrl`
  pointing to the web app. (The 2026-12-07 amendments came with service changes under spec 002,
  plus `Realtime:AllowedOrigins` for the notification hub.)
- Tokens are never readable by scripts (FR-006).
- Pages work from 360 px wide up (FR-030), in light and dark mode, and by keyboard (FR-031).
- Arabic (right-to-left) and English (left-to-right) on the same URLs (FR-033–FR-038); no
  physical left/right Tailwind classes (an ESLint rule enforces this, research R16).

**Scale/Scope**:
- 6 public routes and 11 app routes ([contracts/ui-routes.md](./contracts/ui-routes.md)); since
  added: `/admin/users`, `/profile` and `/teams/[teamId]` (14 app routes).
- 7 user stories, plus US8 (teams) and US9 (notifications) added 2026-12-07.
- About 30 service endpoints used.
- Data volumes come from spec 002 (50 projects, 10,000 tasks, all lists paged by the service).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

The constitution (v2.0.0) is written for the .NET service. This feature changes no service code,
so each principle is applied to the web client in spirit. Deviations are listed under Complexity
Tracking.

| Principle | Assessment | Result |
|---|---|---|
| I. Clean Architecture, Simply Applied | No service project changes, so the layer rule is untouched. In the client, "simplest design" holds: no state-management framework beyond the server-state cache, no repository or service layers, and pure helpers for rules | PASS |
| II. Contract-First REST API | No new service endpoints. The client is generated from the spec 002 contract (R5). The web app's own surface (routes and BFF) is written down in `contracts/` before implementation | PASS |
| III. Test-First (NON-NEGOTIABLE) | Each story's flow tests (MSW) and the BFF tests are written first and must fail first. Playwright e2e covers each story. `dotnet test` remains green (no service changes). The constitution names only .NET test projects, so this deviation is listed in Complexity Tracking | PASS (with justified deviation) |
| IV. Validation & Consistent Errors | Client validation mirrors the contract, but the service stays authoritative. The BFF's own errors are RFC 9457 Problem Details, and internal details are never shown to users | PASS |
| V. Observability | Service logging and `/health` are unchanged. The BFF logs upstream failures (status, path, traceId) server-side and never logs tokens or bodies | PASS |
| Technology Constraints (".NET 11 runtime; no external services") | The web client uses Node/Next.js, as the user explicitly requested in steps 1–3. All new dependencies are OSS npm packages, with no external or paid services | DEVIATION, justified below |
| Workflow (Spec Kit flow; done = tests green) | Followed: specify → plan → tasks → implement. "Done" adds the web checks (quickstart §3) to `dotnet test` | PASS |

**Post-design re-check (after Phase 1)**: unchanged. The design adds no service endpoints. The
BFF is a pass-through with session handling only, documented in `contracts/bff.md`. The tests are
defined in R11 and the quickstart. No new violations.

## Project Structure

### Documentation (this feature)

```text
specs/003-web-ui-core/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R22 decisions
├── data-model.md        # session, capabilities, workflows, forms, URL state, cache map
├── quickstart.md        # run + validation walkthrough
├── contracts/
│   ├── ui-routes.md     # routes, access, email-link mapping, page-state contract
│   └── bff.md           # /bff/auth/*, /bff/api/* pass-through, hub rewrite, error classification
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (`POC-frontend/`)

```text
POC-frontend/
├── .env.example                    # PT_API_BASE_URL=http://localhost:5112
├── next.config.js                  # redirect /auth/sign-in → /sign-in; no-store headers; rewrite /bff/hubs/notifications → service hub
├── vitest.config.mts               # jsdom, setup file, tsconfig paths
├── playwright.config.ts            # baseURL http://localhost:3000, chromium, 360px + desktop projects
├── src/
│   ├── proxy.ts                    # optimistic auth redirect (R3); never redirects for language
│   ├── i18n/request.ts             # next-intl getRequestConfig: cookie → Accept-Language → en (R15)
│   ├── stores/                     # Zustand vanilla stores + StoreProvider + typed hooks (R14)
│   │   ├── ui-store.ts
│   │   ├── toast-store.ts
│   │   ├── session-store.ts
│   │   └── StoreProvider.tsx
│   ├── app/
│   │   ├── layout.tsx              # <html lang dir> from locale, fonts, theme script (no flash), status colour CSS variables, NextIntlClientProvider, Providers
│   │   ├── providers.tsx           # QueryClientProvider (+ devtools in dev), StoreProvider, Toaster
│   │   ├── not-found.tsx
│   │   ├── global-error.tsx        # last-resort boundary, fixed bilingual text (R20)
│   │   ├── page.tsx                # → /dashboard
│   │   ├── bff/
│   │   │   ├── auth/login/route.ts
│   │   │   ├── auth/logout/route.ts
│   │   │   ├── auth/session/route.ts   # refresh/validate pt_at before the notification socket connects (R19)
│   │   │   └── api/[...path]/route.ts
│   │   ├── (public)/
│   │   │   ├── layout.tsx          # centred auth layout
│   │   │   ├── error.tsx           # ErrorFallback (R20)
│   │   │   ├── sign-in/page.tsx
│   │   │   ├── register/page.tsx
│   │   │   ├── activate/page.tsx
│   │   │   ├── forgot-password/page.tsx
│   │   │   ├── reset-password/page.tsx
│   │   │   └── confirm-email/page.tsx
│   │   └── (app)/
│   │       ├── layout.tsx          # shell: sidebar, top bar (notification bell, user menu, role, theme, sign out)
│   │       ├── error.tsx           # ErrorFallback inside the shell (R20)
│   │       ├── dashboard/page.tsx
│   │       ├── projects/page.tsx
│   │       ├── projects/new/page.tsx
│   │       ├── projects/[projectId]/page.tsx          # tabs: overview | tasks | teams | time
│   │       ├── projects/[projectId]/tasks/new/page.tsx
│   │       ├── tasks/[taskId]/page.tsx
│   │       ├── tasks/[taskId]/edit/page.tsx
│   │       ├── teams/[teamId]/page.tsx                # added 2026-12-07 (US8)
│   │       ├── admin/users/page.tsx                   # added after the core slice
│   │       ├── profile/page.tsx                       # added after the core slice
│   │       └── my/{tasks,available,time}/page.tsx
│   ├── features/                   # screen-level components + hooks per story
│   │   ├── auth/                   # forms, useMe, useSignOut
│   │   ├── projects/               # list, detail, create form, status control, hooks
│   │   ├── tasks/                  # list + filters, detail, form, status/assignee controls, comments, history
│   │   ├── my-work/                # my tasks, available tasks
│   │   ├── time/                   # log-time dialog, my time list, entry edit
│   │   ├── dashboard/              # cards, charts, filters
│   │   ├── teams/                  # ProjectTeams tab, TeamDetail, TeamFormDialog, hooks (US8)
│   │   ├── notifications/          # NotificationBell, hooks, connection.ts (SignalR), realtime.ts (US9)
│   │   ├── users/                  # Admin user list + useAssignableUsers
│   │   └── profile/                # profile page (photo validated by the service only)
│   ├── components/                 # shared UI kept/adapted from the theme
│   │   ├── shell/                  # AppShell, Sidebar, Topbar, MobileNav, UserMenu, LanguageSwitcher, ThemeToggle
│   │   ├── errors/ErrorFallback.tsx    # shared error-boundary fallback (R20)
│   │   ├── ui/                     # Card, Button, Field, Select, Badge/StatusBadge, Dialog, Toast, Tabs, DataTable, Pagination, StatusDistribution, EmptyState, ErrorState, Skeleton
│   │   └── charts/                 # BarChart, LineChart, ChartCard, data-table fallback, options, palette (dynamic, ssr:false)
│   ├── lib/
│   │   ├── api/schema.d.ts         # generated (npm run api:types)
│   │   ├── api/client.ts           # openapi-fetch + ApiError classification
│   │   ├── api/query-keys.ts
│   │   ├── bff/                    # cookies, upstream fetch, path guard, refresh (server-only)
│   │   ├── permissions.ts          # capability rules (data-model §3)
│   │   ├── workflow.ts             # TASK_STATUSES, TASK_TRANSITIONS, PROJECT_TRANSITIONS, isOpenTaskStatus
│   │   ├── status-theme.ts         # colour (light/dark) + icon per status, CSS variables (R21)
│   │   ├── forms.ts                # Problem Details → react-hook-form errors
│   │   ├── dates.ts                # utcToday, formatDate, formatInstant
│   │   ├── duration.ts             # parseDuration, formatMinutes
│   │   └── safe-next.ts            # sanitise ?next=
│   └── styles/index.css
├── messages/
│   ├── en.json                     # source catalogue
│   └── ar.json                     # same keys (parity test)
├── tests/
│   ├── unit/                       # lib/*, BFF handlers, stores, i18n parity and locale resolver
│   ├── flows/                      # one suite per user story (MSW + Testing Library)
│   ├── msw/                        # contract-typed handlers + fixtures per role
│   └── e2e/                        # Playwright specs per story + mobile/dark pass
└── public/                         # template demo images removed (R13)
```

**Removed** (R13):
- `src/app/admin/**` and `src/app/rtl/**`;
- `src/app/auth/**`, replaced by `(public)/sign-in`;
- the demo components: `components/admin`, `components/rtl`, `widget`, `calendar`, `fixedPlugin`
  (replaced by the top-bar theme toggle), `dropdown`, `progress`, `checkbox`, `radio`, `switch`,
  and `card/NftCard`;
- `src/Fonts.tsx` (replaced by `@fontsource` imports and CSS), `src/variables/**`,
  `src/routes.tsx`, `src/contexts/SidebarContext` (replaced by the Zustand `ui` store), and
  `types/global.d.ts`
  plus `types/navigation.d.ts` (replaced by the new navigation config);
- `public/img/{nfts,profile,avatars}`.

**Service config only** (`POC-backend`): local runs set `Email__AppBaseUrl=http://localhost:3000`
(quickstart §1). No source changes.

**Structure Decision**: The feature lives in the existing `POC-frontend` Next.js app.
- **By responsibility:**
  - `app/` holds routing and layouts only;
  - `features/<story>` holds screens and their data hooks;
  - `components/` holds the shared UI;
  - `lib/` holds framework-free logic, which is unit-testable.
- **BFF:** the BFF code is server-only (`import 'server-only'`) and is the only place tokens
  exist.
- **Spec location:** the spec documents stay in `POC-backend/specs/`, where Spec Kit is
  initialised.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Web client runtime is Node/Next.js, not .NET (Technology Constraints) | The user asked for the existing Next.js `POC-frontend` app to become the product UI (steps 1–3) | A Razor/Blazor UI would throw away the chosen front-end and its theme. Follow-up: amend the constitution with a "Web client" section (MINOR) |
| Web tests are Vitest/Playwright, not the three .NET test projects (Principle III wording) | Browser UI cannot be tested by xUnit/WebApplicationFactory. The test-first rule is kept: flow tests fail first per story | Testing only through the API would not cover FR-025–FR-031 (states, field errors, role visibility, responsive) |
| BFF Route Handler layer (extra hop) | Keeps tokens out of scripts (FR-006) and avoids a CORS change (no backend change) | Calling the service directly from the browser needs tokens in JS-readable storage and a CORS configuration change |
| Two client state libraries (TanStack Query + Zustand) | User requirement. Responsibilities do not overlap: server cache versus client UI state, with an ownership table in research R14 | Using one tool for both, such as putting server data in Zustand, loses caching, refetch and invalidation, or forces UI state into the query cache |
| A UI component library (PrimeReact 10, unstyled) on top of the hand-built UI kit (added 2026-12-07) | Accessible, keyboard-friendly table, paginator, tag and meter building blocks without hand-rolling them; unstyled + pass-through keeps the app's Tailwind look, dark mode and RTL (research R18) | A styled library theme would clash with the app's tokens; hand-made tables and pagers had drifted between screens |
| Client mirrors authorization and workflow rules (`permissions.ts`, `workflow.ts`) | FR-028 requires showing only allowed actions, and the service exposes no capability flags | Showing every action and relying on refusals fails FR-028 and SC-004. Follow-up: service capability flags |
