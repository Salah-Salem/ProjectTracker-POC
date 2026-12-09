---

description: "Task list for 003-web-ui-core (Project Tracker Web UI — core slice)"
---

# Tasks: Project Tracker Web UI — Core Slice

**Input**: Design documents from `/specs/003-web-ui-core/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui-routes.md,
contracts/bff.md, quickstart.md

**Tests**: Required. Constitution III (Test-First, NON-NEGOTIABLE) applies to the web client
per plan.md Constitution Check and research R11. In each story, the test tasks come first and
MUST fail before the implementation tasks begin.

**Organization**: Tasks are grouped by user story (spec.md US1–US7; US8–US9 and other post-MVP work are in Phase 11), so each story can be built
and checked on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task belongs to (US1–US9)

## Path Conventions

- Unless stated otherwise, every path is relative to **`POC-frontend/`**: `src/`, `tests/`,
  and root config files.
- Service-side paths are prefixed with `POC-backend/`. Only configuration and docs change there.
- Constraint citations use `data-model.md §N "<Form or item>".<field>`. That document is the
  canonical source; tasks do not restate its rules.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependencies, tooling, and removal of the template.

- [X] T001 Remove the unused packages `@tanstack/react-table`, `react-calendar` and `tailwindcss-rtl`, and the `tailwindcss-rtl` plugin entry, in package.json and tailwind.config.js (research R10)
- [X] T002 Add runtime deps `@tanstack/react-query@^5`, `openapi-fetch@^0.17`, `react-hook-form@^7`, `zod@^4`, `@hookform/resolvers@^7`, `zustand@^5`, `next-intl@^4` and `@fontsource-variable/noto-sans-arabic@^5`, and dev deps `@tanstack/react-query-devtools@^5`, `openapi-typescript@^7`, `vitest@^5`, `@vitejs/plugin-react`, `vite-tsconfig-paths`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `msw@^3` and `@playwright/test`, in package.json. Then run `npm install` and confirm no peer conflicts
- [X] T003 Add the npm scripts `api:types` (openapi-typescript `../POC-backend/specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml` → `src/lib/api/schema.d.ts`), `test` (`vitest run`), `test:watch` and `e2e` (`playwright test`) in package.json
- [X] T004 Generate `src/lib/api/schema.d.ts` with `npm run api:types` and commit it. Exclude it from lint in eslint.config.mjs
- [X] T005 [P] Create vitest.config.mts (jsdom, `vite-tsconfig-paths`, setup file `tests/setup.ts`, include `tests/unit/**` and `tests/flows/**`) and tests/setup.ts (jest-dom, MSW server lifecycle, `cleanup`)
- [X] T006 [P] Create playwright.config.ts (baseURL `http://localhost:3000`; projects `desktop-chromium` and `mobile-360` at 360×780; testDir `tests/e2e`)
- [X] T007 [P] Create .env.example with `PT_API_BASE_URL=http://localhost:5090` and `PT_COOKIE_SECURE`, and add `.env.local` to .gitignore (contracts/bff.md, Server configuration). *Note (2026-12-07): the file uses `http://localhost:5112`, the service launch-profile port.*
- [X] T008 [P] Wire next-intl without URL prefixes: wrap next.config.js with `next-intl/plugin`, and create messages/en.json and messages/ar.json with empty namespaces `common`, `nav`, `auth`, `projects`, `tasks`, `myWork`, `time`, `dashboard`, `errors`, `validation` and `enums` (research R15; data-model.md §10 Catalogues)
- [X] T009 Delete the template demo code (research R13, plan.md "Removed"):
  - src/app/admin/**, src/app/rtl/** and src/app/auth/**;
  - src/components/{admin,rtl,widget,calendar,fixedPlugin,dropdown,progress,checkbox,radio,switch};
  - src/components/card/NftCard.tsx, src/variables/**, src/routes.tsx and src/contexts/**;
  - src/types/global.d.ts and src/types/navigation.d.ts;
  - public/img/{nfts,profile,avatars}.

  Then add the permanent redirect `/auth/sign-in` → `/sign-in` and drop the demo `images.remotePatterns` in next.config.js
- [X] T010 Set `"strict": true` in tsconfig.json, then fix the remaining kept files (src/components/{card,charts,icons,navbar,sidebar,footer,fields,link}) until `npm run typecheck` passes. Delete any kept file that has no remaining use
- [X] T011 [P] Set `@typescript-eslint/no-explicit-any` back to `error` (remove the step-2 TODO) in eslint.config.mjs, and fix any findings in the kept files
- [X] T012 [P] Add the RTL-safety lint rule to eslint.config.mjs: `no-restricted-syntax` on `className` string literals that contain physical classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`, `rounded-l`, `rounded-r`, `border-l`, `border-r`), with a message pointing to the logical utility. Then convert the kept components to logical utilities (research R16)
- [X] T013 [P] Replace src/Fonts.tsx with `@fontsource` imports in src/styles/index.css: DM Sans from public/fonts and `@fontsource-variable/noto-sans-arabic`. Set the Tailwind `fontFamily.sans` stack with a `:lang(ar)` override, remove Poppins, and add the Noto Sans Arabic OFL notice to THIRD-PARTY-NOTICES.md (research R17)

**Checkpoint**: `npm run typecheck`, `npm run lint` and `npm test` (no tests yet) run, and no demo route remains.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The BFF, API client, query cache, shared libraries, UI kit, shell skeleton and test
harness that every story uses.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests first (must fail before T026–T046; T022–T023 are harness tasks)

- [X] T014 [P] Unit tests for the path guard and upstream URL builder in tests/unit/bff/path-guard.test.ts. Cover every rejection case in contracts/bff.md, `/bff/api/{...path}` (`.`, `..`, `\`, `%2F`, `%5C`, empty segment, origin mismatch)
- [X] T015 [P] Unit tests for the `/bff/api/[...path]` handler with mocked `fetch` in tests/unit/bff/api-route.test.ts. Cover every item in contracts/bff.md "Test obligations" that concerns forwarding:
  - header allow-list and no cookie forwarding;
  - refresh when `pt_at` is missing;
  - 401 → refresh → single retry;
  - refresh failure → 401 + `X-Session-Ended` with cookies cleared;
  - no cookies → 401 without an upstream call;
  - `X-PT-Client` and `Origin` checks;
  - `Location` rewrite;
  - network error → 502 problem+json;
  - public endpoints sent without `Authorization`.
- [X] T016 [P] Unit tests for the API error classification in tests/unit/api/client.test.ts. Cover every row of the contracts/bff.md "Client error classification" table
- [X] T017 [P] Unit tests for the Problem Details → form error mapping in tests/unit/forms.test.ts. Cover camelCase field keys mapped to fields, known hints mapped to `errors.field.<field>.<hint>` keys and unknown ones to `errors.field.invalid`, unknown keys and `detail` going to the form-level error, and values kept (data-model.md §5, "Problem Details mapping"; spec FR-038)
- [X] T018 [P] Unit tests for `utcToday`, `formatDate` (no time-zone shift), `formatInstant`, `parseDuration` and `formatMinutes` in tests/unit/dates-duration.test.ts (data-model.md §8)
- [X] T019 [P] Unit tests for `safeNext` in tests/unit/safe-next.test.ts. Accept only paths that start with a single `/`; reject `//x`, `/\x`, absolute URLs and `javascript:` (data-model.md §6 `/sign-in`.next)
- [X] T020 [P] Unit tests for `TASK_TRANSITIONS`, `PROJECT_TRANSITIONS` and the status display groups in tests/unit/workflow.test.ts. Each row of data-model.md §4 is asserted, including the override and Admin-only reopen. *Note (2026-12-07): status display groups no longer exist; see T125.*
- [X] T021 [P] Unit tests for every capability rule in data-model.md §3 in tests/unit/permissions.test.ts. Use a table-driven test across the four roles × PM/TL/assignee/archived variations
- [X] T022 [P] Create the MSW test harness in tests/msw/server.ts, tests/msw/handlers.ts and tests/msw/fixtures.ts:
  - handlers typed against `src/lib/api/schema.d.ts` paths under `/bff/api/*`;
  - per-role `me` fixtures (Admin, PM, TL, Member);
  - projects WEB and OPS, with teams, members, tasks in each status, comments, time logs and dashboard data;
  - helpers to return 400 / 403 / 404 / 409 / 429 / 401+`X-Session-Ended`.
- [X] T023 [P] Create a test render helper in tests/render.tsx. It wraps components in a fresh QueryClient, a fresh `StoreProvider`, `NextIntlClientProvider` with the real `messages/{en,ar}.json` for a chosen locale (default `en`) with `dir` applied to the container, and a mocked Next router (`next/navigation`), and sets the current user role
- [X] T024 [P] Unit tests for the Zustand stores in tests/unit/stores.test.ts, using vanilla `createStore` instances. Cover every store, field and action in data-model.md §9: `ui` defaults and the persisted keys `pt-ui` v1 (`theme`, `sidebarCollapsed` only), `setLocale` writing `pt_locale` and `<html lang dir>`, `toast` auto-dismiss (errors stay), and `session.markEnding()` returning `true` only once
- [X] T025 [P] Unit tests for i18n in tests/unit/i18n.test.ts:
  - catalogue parity: `ar.json` and `en.json` have identical key sets and ICU argument names, with no empty values;
  - the locale resolver order (data-model.md §10 Resolution order): cookie, then `Accept-Language` (`ar-EG,ar;q=0.9` → `ar`; `fr` → `en`), then `en`;
  - the format locale (`ar` → Western digits) for numbers, dates and `formatMinutes`.

### Implementation

- [X] T026 Implement the server-only session cookie helpers in src/lib/bff/cookies.ts: set and clear `pt_at`/`pt_rt` with the lifetimes and flags in data-model.md §1 (Session `pt_at`, `pt_rt`), and `Secure` driven by `PT_COOKIE_SECURE`
- [X] T027 Implement the server-only path guard and upstream request builder in src/lib/bff/upstream.ts:
  - a fixed `PT_API_BASE_URL` origin and an origin assertion;
  - header allow-list;
  - `redirect: 'error'` and `cache: 'no-store'`;
  - 1 MiB body limit;
  - errors produced by the BFF returned as problem+json.

  Follow contracts/bff.md "Common request rules" and the `/bff/api` section
- [X] T028 Implement the server-only refresh-and-retry logic in src/lib/bff/session.ts: refresh before the call when `pt_at` is missing, refresh once on a 401 and retry, and on refresh failure clear the cookies and return session-ended. Log upstream failures without tokens or bodies (plan.md Constitution Check V)
- [X] T029 Implement the catch-all BFF route in src/app/bff/api/[...path]/route.ts (GET/POST/PUT/PATCH/DELETE) using T026–T028. Enforce `X-PT-Client` and same-origin `Origin` on mutating methods, and pass the upstream response through with `Location` rewritten (makes T014–T015 pass)
- [X] T030 Implement the typed client in src/lib/api/client.ts: an `openapi-fetch` client with `baseUrl: '/bff'` and the `X-PT-Client: web` header, plus an `ApiError` classification (`SessionEnded`, `ValidationError`, `Forbidden`, `NotFound`, `Conflict`, `RateLimited`, `Unavailable`) per contracts/bff.md (makes T016 pass)
- [X] T031 Implement src/i18n/request.ts (`getRequestConfig`) and src/i18n/locale.ts, a pure resolver exported for tests, per data-model.md §10 (Resolution order, Direction) (makes the resolver part of T025 pass)
- [X] T032 [P] Implement the Zustand stores in src/stores/ui-store.ts, src/stores/toast-store.ts and src/stores/session-store.ts as vanilla `createStore` factories, with `persist` for `ui`. Add src/stores/StoreProvider.tsx (one instance per request through `useRef`, React context) and typed selector hooks `useUiStore`, `useToastStore` and `useSessionStore`, following the Zustand Next.js guide (research R14; data-model.md §9; makes T024 pass)
- [X] T033 [P] Implement the query-key factory in src/lib/api/query-keys.ts and the invalidation helpers in src/lib/api/invalidate.ts. Both follow data-model.md §7, "Cache map"
- [X] T034 [P] Implement src/lib/forms.ts, which applies an `ApiError` to react-hook-form via `setError` and a form-level message. It stores **message keys** (translated by `Field`), not text (research R15; makes T017 pass)
- [X] T035 [P] Implement src/lib/dates.ts and src/lib/duration.ts. Formatters take the locale and use the format locale from data-model.md §10 (`ar-u-nu-latn`) (makes T018 pass)
- [X] T036 [P] Implement src/lib/safe-next.ts (makes T019 pass)
- [X] T037 [P] Implement src/lib/workflow.ts (makes T020 pass)
- [X] T038 [P] Implement src/lib/permissions.ts as pure functions over `me`, the project, teams and the task (makes T021 pass)
- [X] T039 Implement src/app/providers.tsx, following the TanStack Query React quick start (research R4):
  - a `QueryClient` created with `useState(() => new QueryClient(...))`: `staleTime` 30 s, retry 1, no retry on 4xx;
  - a global `QueryCache`/`MutationCache` `onError` that, on `SessionEnded`, calls `session-store.markEnding()` and, only when that returns `true`, clears the cache and redirects to `/sign-in?next=<current>&reason=session-ended`;
  - `QueryClientProvider`, `ReactQueryDevtools` (development only), `StoreProvider`, and the toaster bound to `toast-store`.

  Wire it into src/app/layout.tsx: `<html lang dir>` from `getLocale()`, `NextIntlClientProvider`, a no-flash theme script that reads `localStorage` `pt-ui`, and the fonts
- [X] T040 [P] Build the shared UI kit in src/components/ui/ (from the theme's Card and Tailwind tokens), using logical utilities only and `rtl:-scale-x-100` on directional icons (research R16). `Field` translates validation and error message keys, and `Toast` renders `toast-store` items:
  - `Button` (loading/disabled), `Field` (label, error, hint), `Input`, `Select`, `Textarea`;
  - `Badge` (text + colour), `StatusBadge`, `PriorityBadge`;
  - `Dialog` (focus trap, Esc), `ConfirmDialog`, `Toast`, `Tabs`, `Pagination`;
  - `Skeleton`, `EmptyState`, `ErrorState` (Retry), `PermissionMessage`.
- [X] T041 [P] Implement src/components/shell/LanguageSwitcher.tsx: an accessible toggle (العربية / English) that calls `ui-store.setLocale`, keeps the current path, query and form state (no navigation, only `router.refresh()`), and shows each language name in its own language (spec FR-034)
- [X] T042 [P] Fill the shared catalogues in messages/en.json and messages/ar.json: `common`, `nav`, `errors` (one generic message per error kind plus `errors.field.*` hints), `validation` and `enums` (data-model.md §10 Translated enums). Make the parity test in T025 pass

  All of them keyboard-operable, with visible focus (FR-031)
- [X] T043 [P] Implement the page-state helper `QueryState` in src/components/ui/QueryState.tsx. It renders exactly one of loading / empty / error / not-found / content, per contracts/ui-routes.md "Page-state contract", and handles `NotFound` and `Unavailable` (FR-025, FR-027)
- [X] T044 [P] Implement the app-wide not-found page in src/app/not-found.tsx and the root redirect `/` → `/dashboard` in src/app/page.tsx
- [X] T045 Build the signed-in shell skeleton in src/app/(app)/layout.tsx and src/components/shell/{Sidebar,Topbar,MobileNav}.tsx, adapted from the template navbar and sidebar:
  - navigation entries Dashboard, Projects, My tasks, Available tasks, My time, with labels from `nav` messages;
  - the dark-mode toggle and sidebar collapse bound to the Zustand `ui` store (data-model.md §9), replacing `SidebarContext`;
  - the `LanguageSwitcher` in the top bar;
  - a collapsible menu below the `md` breakpoint, opening from the inline-start side (`mobileNavOpen`);
  - a placeholder slot for the user menu, which T055 fills in (FR-002, FR-030)
- [X] T046 Build the public layout in src/app/(public)/layout.tsx: a centred card, the theme toggle and the `LanguageSwitcher`, with no app navigation

**Checkpoint**: `npm test` passes the Phase 2 unit tests, the BFF is reachable at `/bff/api/health`-style paths, and the shell renders.

---

## Phase 3: User Story 1 - Sign in and stay signed in (Priority: P1) 🎯 MVP

**Goal**: Sign in, a silent session renewal, return to the page you were on, and sign out
(spec.md US1, FR-003–FR-008).

**Independent Test**: Sign in as Admin and as Member, stay idle for more than 15 minutes, then
navigate without a password prompt. Sign out and confirm protected pages redirect. A wrong
password gives the generic message (quickstart.md US1).

### Tests for User Story 1 (write first, must fail)

- [X] T047 [P] [US1] Unit tests for `POST /bff/auth/login` and `POST /bff/auth/logout` in tests/unit/bff/auth-routes.test.ts. Cover:
  - cookies set with the data-model.md §1 attributes and no tokens in the body;
  - 401 and 429 passed through;
  - 502 on a network error;
  - logout always returns 204 and clears the cookies.
- [X] T048 [P] [US1] Unit tests for `src/proxy.ts` in tests/unit/proxy.test.ts:
  - a protected path without `pt_rt` → `/sign-in?next=<path+query>`;
  - `/sign-in` or `/register` with `pt_rt` → `/dashboard`;
  - the matcher excludes `_next`, static files and `/bff` (research R3).
- [X] T049 [P] [US1] Flow tests in tests/flows/us1-sign-in.test.tsx (spec.md US1 AS1–AS7):
  - a successful sign-in goes to `next`, or to `/dashboard` when there is none;
  - any 401 shows the same generic message;
  - a 429 shows "too many attempts";
  - submit is disabled while pending;
  - the `reason` banners show;
  - a session ended mid-query redirects with `reason=session-ended`;
  - the user menu shows the name and role;
  - sign out calls the BFF and clears the cache;
  - in Arabic: the generic error, the banners and the role label are shown in Arabic, and the layout is `dir="rtl"`.
- [X] T050 [P] [US1] Playwright e2e in tests/e2e/us1-session.spec.ts (quickstart.md US1 steps 1–6): a deep link → sign-in → back to the link; a wrong password; sign out and Back; cookies are HttpOnly and no tokens appear in web storage

### Implementation for User Story 1

- [X] T051 [US1] Implement src/app/bff/auth/login/route.ts and src/app/bff/auth/logout/route.ts using src/lib/bff/* (contracts/bff.md; makes T047 pass)
- [X] T052 [US1] Implement the optimistic redirect in src/proxy.ts with `config.matcher`, using `safeNext` (makes T048 pass)
- [X] T053 [P] [US1] Implement the zod schema for the sign-in form in src/features/auth/schemas.ts (data-model.md §5 "Sign in".email, "Sign in".password)
- [X] T054 [US1] Implement the sign-in page in src/app/(public)/sign-in/page.tsx and src/features/auth/SignInForm.tsx. It shows one generic error for any 401, a rate-limit message for 429, banners for `reason=session-ended|activated|password-reset`, and links to Create account and Forgot password, and redirects to `safeNext(next)` (FR-007, FR-008)
- [X] T055 [US1] Implement `useMe` (`['me']`, refetch on focus) and `useSignOut` (BFF logout, `queryClient.clear()`, redirect to `/sign-in`) in src/features/auth/hooks.ts. Add the user menu (display name, role label, Sign out) in src/components/shell/UserMenu.tsx and fill the T045 slot (FR-002, FR-005)
- [X] T056 [US1] Make protected pages non-cacheable after sign-out by sending `Cache-Control: no-store` for the `(app)` group (headers in next.config.js), so Back does not reveal data (US1 AS5)
- [X] T057 [US1] Add the `auth` sign-in and user-menu strings, the `reason` banners and the session-ended message to messages/en.json and messages/ar.json, and use them in the US1 components (FR-033)

**Checkpoint**: US1 flow tests and the e2e test pass. The MVP shell is usable with sign-in and sign-out.

---

## Phase 4: User Story 2 - Browse and manage projects (Priority: P1)

**Goal**: A project list and detail view; Admin creates projects; Admin or the project's PM
changes status; Admin archives (spec.md US2, FR-010–FR-012).

**Independent Test**: As Admin, create WEB, see it in the list and move it to Active. As its PM,
only WEB is listed. As an outside Member, `/projects/<id>` shows not-found (quickstart.md US2).

### Tests for User Story 2 (write first, must fail)

- [X] T058 [P] [US2] Flow tests in tests/flows/us2-projects.test.tsx (spec.md US2 AS1–AS8):
  - list paging, search and status filter kept in the URL;
  - "New project" shown only to Admin;
  - create → redirect to the detail page;
  - a duplicate key shows a field error on `key`;
  - detail shows overview, members and effort, and the time summary only when `canSeeTimeSummary`;
  - status control offers only `allowedProjectTargets`;
  - a 409 conflict banner with "Load latest";
  - Archive is Admin-only and asks for confirmation;
  - an archived project is read-only;
  - a 404 shows the not-found page;
  - in Arabic: status and priority badges and the duplicate-key field error are shown in Arabic, with no English service text (FR-038).
- [X] T059 [P] [US2] Playwright e2e in tests/e2e/us2-projects.spec.ts (quickstart.md US2 steps 1–3)

### Implementation for User Story 2

- [X] T060 [P] [US2] Implement the project query and mutation hooks in src/features/projects/hooks.ts:
  - queries: `useProjects(filters)`, `useProject(id)`, `useProjectMembers`, `useProjectTeams`, `useTimeSummary`;
  - mutations: `useCreateProject`, `useChangeProjectStatus` (sends `version`, plus `override` when chosen), `useArchiveProject`;
  - invalidation per data-model.md §7.
- [X] T061 [P] [US2] Implement the zod schemas in src/features/projects/schemas.ts (data-model.md §5 "New project".key, .name, .description, .priority, .startDate, .targetEndDate, .projectManagerId; "Project status".status, .override)
- [X] T062 [US2] Implement the projects list page in src/app/(app)/projects/page.tsx with src/features/projects/ProjectList.tsx:
  - a responsive table that becomes cards below `md` (*superseded 2026-12-07: the shared `DataTable` scrolls horizontally instead; T121*);
  - status and priority badges;
  - search and status filter synced to searchParams (data-model.md §6 `/projects`);
  - pagination and the "New project" button gated by `canCreateProject`;
  - `QueryState` for each state.
- [X] T063 [US2] Implement the new-project page in src/app/(app)/projects/new/page.tsx with src/features/projects/ProjectForm.tsx:
  - the PM picker from `/api/users?role=ProjectManager&isActive=true`;
  - Problem Details mapped to fields;
  - non-Admins see `PermissionMessage`;
  - success redirects to `/projects/{id}`.
- [X] T064 [US2] Implement the project detail page in src/app/(app)/projects/[projectId]/page.tsx with src/features/projects/ProjectDetail.tsx:
  - tabs `overview|tasks|time` in searchParams;
  - overview: status, priority, dates, manager, member list, estimated vs. logged effort and task counts;
  - time tab: the `TimeSummary` by task and by user when `canSeeTimeSummary`;
  - archived banner;
  - not-found for 404.

  The tasks tab is filled by T075.
- [X] T065 [US2] Implement src/features/projects/ProjectStatusControl.tsx and ArchiveProjectButton.tsx:
  - the allowed targets from `workflow.ts`/`permissions.ts`;
  - the Admin override checkbox only for →Closed;
  - a `ConfirmDialog` for archive;
  - the conflict banner, which keeps the choice and offers "Load latest" (FR-012, FR-027, spec Edge Cases "Stale data").
- [X] T066 [US2] Add the `projects` strings (list, filters, form labels, status control, archive confirmation, conflict banner, the known field hint `errors.field.key.taken`) to messages/en.json and messages/ar.json, and use them in the US2 components (FR-033, FR-038)

**Checkpoint**: US1 and US2 work on their own, and the US2 tests pass.

---

## Phase 5: User Story 3 - Create, assign and progress tasks (Priority: P1)

**Goal**: A filtered project task list, the task page, create/edit/archive, the status workflow,
assignment, comments and history (spec.md US3, FR-013–FR-017, FR-019).

**Independent Test**: As a PM, create WEB-1, assign it, and move it New → In Progress (*Active since 2026-12-07*) → Resolved
→ Closed while History records each step. A Member sees no create or edit actions. Editing in two
tabs gives a conflict (quickstart.md US3).

### Tests for User Story 3 (write first, must fail)

- [X] T067 [P] [US3] Flow tests for the task list in tests/flows/us3-task-list.test.tsx (US3 AS1, AS3; FR-013):
  - filters for team, assignee (`me`/`none`/id), status (multi), priority (multi), due range, search and sort;
  - paging;
  - all filters round-trip through the URL;
  - "New task" visible to Admin, PM and TL only;
  - an empty state when no tasks match.
- [X] T068 [P] [US3] Flow tests for the task page in tests/flows/us3-task-detail.test.tsx (US3 AS2, AS4–AS9):
  - create sends the right body and redirects to `/tasks/{id}`;
  - the detail shows every field, estimate vs. logged and history;
  - the status control offers only `allowedTaskTargets`, plus override Closed for Admin/PM with confirmation;
  - the assignee picker lists only `assigneeOptions` (TL limited to their team) and supports unassign;
  - edit sends `version`, and a 409 shows the conflict banner with input kept and "Load latest";
  - comments: add; edit/delete only while `canEdit`; Admin/PM can delete any;
  - a Member sees no edit, archive or assign actions;
  - a 404 shows not-found;
  - in Arabic: workflow status names are translated, the task key `WEB-1` renders left-to-right inside RTL text, and the conflict banner is in Arabic.
- [X] T069 [P] [US3] Playwright e2e in tests/e2e/us3-tasks.spec.ts (quickstart.md US3 steps 1–4; a member is added to WEB through the API in the test setup)

### Implementation for User Story 3

- [X] T070 [P] [US3] Implement the task query and mutation hooks in src/features/tasks/hooks.ts:
  - queries: `useProjectTasks(projectId, filters)`, `useTask`, `useTaskHistory`, `useTaskComments`;
  - mutations: `useCreateTask`, `useUpdateTask`, `useArchiveTask`, `useChangeTaskStatus`, `useChangeAssignee`, `useAddComment`, `useEditComment`, `useDeleteComment`;
  - invalidation per data-model.md §7.
- [X] T071 [P] [US3] Implement the zod schemas in src/features/tasks/schemas.ts:
  - data-model.md §5 "New / edit task": .title, .description, .teamId, .priority, .assigneeId, .startDate, .dueDate, .estimate, .labels, .allowSelfAssignment, .version;
  - "Task status": .status, .note, .override, .version;
  - "Assignee": .assigneeId, .version;
  - "Comment": .content.
- [X] T072 [P] [US3] Implement src/features/tasks/TaskFilters.tsx, which reads and writes the data-model.md §6 `/projects/[id]` (Tasks tab) searchParams, with a "Clear filters" action
- [X] T073 [P] [US3] Implement src/features/tasks/TaskTable.tsx: a responsive table that becomes cards below `md` (*since 2026-12-07 built on the shared `DataTable`, scrolling horizontally; T121*) (columns start at inline-start; keys in `<bdi dir="ltr">`, titles in `<bdi>`), with key, title, status and priority badges, assignee, due date and an overdue marker; sortable column headers bound to `sort`
- [X] T074 [P] [US3] Implement src/features/tasks/HistoryList.tsx (status and assignment entries, oldest first, with `formatInstant`) and src/features/tasks/Comments.tsx (thread, add form, edit and delete per `canEditComment`/`canDeleteComment`, delete confirmation)
- [X] T075 [US3] Wire the Tasks tab of src/features/projects/ProjectDetail.tsx to TaskFilters, TaskTable, Pagination and `QueryState`, with the "New task" button gated by `canCreateTask(project)`
- [X] T076 [US3] Implement src/features/tasks/TaskForm.tsx (create and edit; estimate as hours and minutes through `parseDuration`; labels input up to the cited limits; team select from `useProjectTeams`; assignee select (create only) from `assigneeOptions`; Problem Details mapped to fields). Add the pages src/app/(app)/projects/[projectId]/tasks/new/page.tsx and src/app/(app)/tasks/[taskId]/edit/page.tsx; without permission, `PermissionMessage` is shown
- [X] T077 [US3] Implement src/features/tasks/TaskStatusControl.tsx (allowed targets, optional note, override confirmation) and src/features/tasks/AssigneeControl.tsx (eligible options, unassign). Both send `version` and show the conflict banner on 409
- [X] T078 [US3] Implement the task page in src/app/(app)/tasks/[taskId]/page.tsx with src/features/tasks/TaskDetail.tsx:
  - all fields, estimate vs. logged and labels;
  - status and assignee controls;
  - Edit and Archive (confirm) gated by `canEditTask`/`canArchiveTask`;
  - History and Comments sections;
  - not-found handling.
- [X] T079 [US3] Add the `tasks` strings (list, filters, form, status/assignee controls, override confirmation, history, comments) to messages/en.json and messages/ar.json, and use them in the US3 components (FR-033)

  It loads the project's members and teams for the permission checks. The time section is filled by T093.

**Checkpoint**: US1–US3 work, and the core tracker is usable from the browser.

---

## Phase 6: User Story 4 - My work: my tasks and available tasks (Priority: P2)

**Goal**: The personal task list across projects, and the available-tasks list with one-action
self-assign (spec.md US4, FR-018).

**Independent Test**: As a Member, take an available task and see it move to My tasks. Taking it
at the same moment from two sessions gives "no longer available" (quickstart.md US4).

### Tests for User Story 4 (write first, must fail)

- [X] T080 [P] [US4] Flow tests in tests/flows/us4-my-work.test.tsx (US4 AS1–AS4):
  - My tasks lists the assigned tasks with project, key, status, priority and due date, highlights overdue tasks, and supports the `includeDone` toggle and paging;
  - Available lists tasks with a "Take task" action;
  - taking a task removes it from Available and invalidates My tasks;
  - a 409 shows "this task is no longer available" and refetches.
- [X] T081 [P] [US4] Playwright e2e in tests/e2e/us4-my-work.spec.ts (quickstart.md US4 steps 1–2, using two browser contexts)

### Implementation for User Story 4

- [X] T082 [P] [US4] Implement `useMyTasks(includeDone, page)`, `useAvailableTasks(page)` and `useSelfAssign` (invalidates `['tasks','available']`, `['tasks','mine']`, `['task', id]` and `['dashboard']`) in src/features/my-work/hooks.ts
- [X] T083 [US4] Implement the My tasks page in src/app/(app)/my/tasks/page.tsx with src/features/my-work/MyTasks.tsx, reusing `TaskTable` with a project column, `includeDone` and `page` in searchParams (data-model.md §6 `/my/tasks`), and an empty state that links to Available tasks
- [X] T084 [US4] Implement the Available tasks page in src/app/(app)/my/available/page.tsx with src/features/my-work/AvailableTasks.tsx: a "Take task" button per row (disabled while pending) and the 409 message with a refetch; also add the "Take task" action to TaskDetail when `canSelfAssign(task)` (src/features/tasks/TaskDetail.tsx)
- [X] T085 [US4] Add the `myWork` strings (My tasks, Available tasks, "Take task", the no-longer-available message) to messages/en.json and messages/ar.json, and use them in the US4 components (FR-033)

**Checkpoint**: US4 works on its own on top of US1.

---

## Phase 7: User Story 5 - Log and review my time (Priority: P2)

**Goal**: Log time from the task page; My time with range totals; correct entries within 7 days
(spec.md US5, FR-020–FR-022).

**Independent Test**: Log 1 h 30 m today and see the task's logged time increase by 90 minutes.
0 m, 25 h and a future UTC date are refused at the field. An entry older than 7 days shows no
actions (quickstart.md US5).

### Tests for User Story 5 (write first, must fail)

- [X] T086 [P] [US5] Flow tests in tests/flows/us5-time.test.tsx (US5 AS1–AS6):
  - the log-time dialog defaults to `utcToday()` and its `max` is the UTC date, including when the browser time zone is UTC+14 and UTC−12;
  - in Arabic: duration unit words are translated and digits are Western;
  - hours and minutes convert to minutes;
  - 0 m and over 24 h are blocked client-side;
  - a service 400 `workDate` or `durationMinutes` is shown on that field;
  - the task's logged time updates without a page reload;
  - My time lists entries newest first with the range total and changes the `from`/`to` range;
  - edit and delete are available only per `canEditTimeLog`, and delete asks for confirmation;
  - the task page lists entries for viewers allowed to see them.
- [X] T087 [P] [US5] Playwright e2e in tests/e2e/us5-time.spec.ts (quickstart.md US5 steps 1–3)

### Implementation for User Story 5

- [X] T088 [P] [US5] Implement `useTaskTimeLogs`, `useMyTimeLogs(filters)`, `useLogTime`, `useEditTimeLog` and `useDeleteTimeLog` with data-model.md §7 invalidation in src/features/time/hooks.ts
- [X] T089 [P] [US5] Implement the zod schema in src/features/time/schemas.ts (data-model.md §5 "Time log".workDate, "Time log".duration, "Time log".description). This task narrows the canonical rule by computing the `workDate` maximum at validation time from `utcToday()`, not at module load
- [X] T090 [US5] Implement src/features/time/LogTimeDialog.tsx: date input with `max=utcToday()`, hours and minutes fields, note, Problem Details mapped to fields; reused for editing an entry
- [X] T091 [US5] Implement the My time page in src/app/(app)/my/time/page.tsx with src/features/time/MyTime.tsx:
  - a date-range filter (default the last 30 days) in searchParams (data-model.md §6 `/my/time`);
  - a total for the range from `totalMinutes`;
  - an entries table or cards (date, project/task key linking to the task, duration, note);
  - edit and delete per `canEditTimeLog`;
  - pagination.
- [X] T092 [P] [US5] Implement src/features/time/TaskTimeLogs.tsx, which lists a task's entries (user, date, duration, note) with edit and delete per `canEditTimeLog`
- [X] T093 [US5] Add a "Log time" button (opens LogTimeDialog) and the TaskTimeLogs section to src/features/tasks/TaskDetail.tsx
- [X] T094 [US5] Add the `time` strings (dialog, duration units, My time, totals, delete confirmation, the known hint `errors.field.workDate.future`) to messages/en.json and messages/ar.json, and use them in the US5 components (FR-033, FR-038)

**Checkpoint**: US5 works on its own on top of US1, with tasks reached by deep link or US3.

---

## Phase 8: User Story 6 - Register, activate, accept invitation, reset password (Priority: P2)

**Goal**: The public account-access pages served at the addresses the service puts in its emails
(spec.md US6, FR-007–FR-009; contracts/ui-routes.md "Email link mapping").

**Independent Test**: Register, activate from the `.eml` link and sign in. A reused link shows the
next step. Forgot-password gives the same message for any email (quickstart.md US6).

### Tests for User Story 6 (write first, must fail)

- [X] T095 [P] [US6] Flow tests in tests/flows/us6-account-access.test.tsx (US6 AS1–AS6):
  - register shows the same confirmation for a 202 and for a duplicate;
  - `/activate` and `/reset-password` without `email` or `token` show invalid-link without calling the service;
  - password rules are shown and checked, and a mismatch is blocked;
  - a 400 invalid/expired token shows the next-step message;
  - success redirects to `/sign-in?reason=activated|password-reset`;
  - forgot-password shows the same message for any email, and a 429 is handled;
  - confirm-email shows success or invalid-link.
- [X] T096 [P] [US6] Playwright e2e in tests/e2e/us6-account-access.spec.ts (quickstart.md US6 steps 1–4). It reads the newest `.eml` file from `../POC-backend/src/ProjectTracker.Api/App_Data/mail/` to follow the links

### Implementation for User Story 6

- [X] T097 [P] [US6] Add the zod schemas to src/features/auth/schemas.ts (data-model.md §5 "Register".firstName, "Register".lastName, "Register".email; "Set password".email, .token, .newPassword, .confirm; "Forgot password".email). Show the password rules from research R6 as a checklist hint
- [X] T098 [US6] Implement the register page in src/app/(public)/register/page.tsx with src/features/auth/RegisterForm.tsx (the same confirmation panel whatever the outcome; field errors only for a 400)
- [X] T099 [US6] Implement the shared src/features/auth/SetPasswordForm.tsx (shows the email it applies to; rule checklist; confirm field; invalid/expired message with the next step per page) and use it in src/app/(public)/activate/page.tsx (`POST /api/auth/activate`, used for both activation and invitation per research R8) and src/app/(public)/reset-password/page.tsx (`POST /api/auth/reset-password`)
- [X] T100 [P] [US6] Implement the forgot-password page in src/app/(public)/forgot-password/page.tsx with src/features/auth/ForgotPasswordForm.tsx (the same confirmation for any email; 429 message)
- [X] T101 [P] [US6] Implement the confirm-email page in src/app/(public)/confirm-email/page.tsx (`POST /api/auth/confirm-email` with `userId`, `email` and `token` from the URL; success or invalid-link; a link to sign in)
- [X] T102 [US6] Add the `auth` strings for register, activate, reset, forgot password and confirm email (confirmations, password-rule checklist, invalid-link next steps) to messages/en.json and messages/ar.json, and use them in the US6 components (FR-033)

**Checkpoint**: Every emailed link opens a working web page.

---

## Phase 9: User Story 7 - Role-aware dashboard (Priority: P3)

**Goal**: Summary cards and charts for the user's scope, with filters that apply to every card and
chart together (spec.md US7, FR-023–FR-024).

**Independent Test**: Admin, PM and Member see numbers that match the service's figures for each
of them. A project filter changes every card and chart together, and Clear resets them
(quickstart.md US7).

### Tests for User Story 7 (write first, must fail)

- [X] T103 [P] [US7] Flow tests in tests/flows/us7-dashboard.test.tsx (US7 AS1–AS5):
  - cards render the `DashboardSummary` values unchanged, with Blocked shown separately (*superseded 2026-12-07: five statuses, no Blocked; T126*);
  - every chart receives the service `ChartData` labels and series unchanged;
  - Member scope (`scope: Personal`) shows My tasks, upcoming deadlines and logged time, and hides manager-only charts;
  - filters are written to searchParams, sent to every dashboard request, and cleared in one action;
  - an empty chart shows the empty state;
  - clicking the "Overdue" and "Assigned to me" cards navigates to the matching task list;
  - in Arabic: card and chart titles and enum chart labels are translated.
- [X] T104 [P] [US7] Playwright e2e in tests/e2e/us7-dashboard.spec.ts (quickstart.md US7 steps 1–2, as Admin, PM and Member)

### Implementation for User Story 7

- [X] T105 [P] [US7] Implement the dashboard hooks in src/features/dashboard/hooks.ts: `useDashboardSummary(filters)` and one hook per chart endpoint (`projects-by-status`, `tasks-by-status`, `tasks-by-priority`, `tasks-over-time` (*removed 2026-12-07, T127*), `workload`, `effort`, `overdue-by-project`, plus `time-summary`), all keyed `['dashboard', endpoint, filters]`
- [X] T106 [P] [US7] Rework src/components/charts/{BarChart,PieChart,LineChart}.tsx into typed wrappers that take `ChartData`. Load them with `next/dynamic` (`ssr: false`), apply a palette validated for light and dark (follow the `dataviz` skill when building this task), and give each chart a translated accessible title and description and a data-table fallback. Enum labels go through `enums.*`. In RTL, reverse the category order and set the y-axis `opposite`. Show `EmptyState` when the chart has no data (research R9, R16; FR-031, FR-036)
- [X] T107 [P] [US7] Implement src/features/dashboard/DashboardFilters.tsx with date range, project, team, assignee, status and priority bound to searchParams (data-model.md §6 `/dashboard`), visible active-filter chips and "Clear all"
- [X] T108 [US7] Implement the dashboard page in src/app/(app)/dashboard/page.tsx with src/features/dashboard/Dashboard.tsx:
  - summary cards (status groups per data-model.md §4, overdue, assigned to me), linking to `/my/tasks` or a filtered task list (*since 2026-12-07 the Tasks card shows the five-status `StatusDistribution`; T126*);
  - the chart grid chosen by `scope`;
  - for Member scope, upcoming deadlines and logged time in the range (*every role since 2026-12-07; T127*);
  - `QueryState` for each card and chart.
- [X] T109 [US7] Add the `dashboard` strings (card titles, chart titles and descriptions, filter labels, empty states, scope names) to messages/en.json and messages/ar.json, and use them in the US7 components (FR-033)

**Checkpoint**: All seven stories work on their own.

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Cross-story quality, documentation and the final checks.

- [X] T110 [P] Responsive and dark-mode e2e pass in tests/e2e/cross-cutting.spec.ts (quickstart.md "Cross-cutting" 1–4):
  - every route at 360 px with no horizontal overflow and the navigation reachable through the menu;
  - dark mode on every route;
  - with the service stopped, an error state with Retry;
  - demo addresses return not-found, and `/auth/sign-in` redirects.
- [X] T111 [P] Arabic and RTL e2e pass in tests/e2e/i18n-rtl.spec.ts (quickstart.md "Languages" 1–5):
  - `Accept-Language` picks the language;
  - switching keeps form input and takes under 1 s (SC-012);
  - in Arabic, every route at desktop and 360 px has `dir=rtl`, no horizontal overflow, and the navigation on the right;
  - no Latin UI strings remain outside user data, checked by matching the rendered text against the `en.json` values (SC-010, SC-011);
  - the language persists across a reload.
- [ ] T112 Review the Arabic copy in messages/ar.json with an Arabic speaker: terminology for roles, statuses and priorities used consistently, natural phrasing, and correct ICU plurals. Record the agreed glossary at the top of messages/README.md
- [X] T113 [P] Accessibility check: add `@axe-core/playwright` as a dev dependency and run axe on every route in tests/e2e/a11y.spec.ts. Fix serious and critical issues: labels, contrast, focus order, and status shown by more than colour (FR-031)
- [X] T114 [P] Network-failure handling: every mutation shows "Nothing was saved" on `Unavailable`, and lists show `ErrorState` with Retry. Extend tests/flows/cross-cutting.test.tsx and fix any gaps in src/features/**
- [X] T115 Remove any template leftovers that are still unused (`npx knip` or a manual grep for unreferenced files in src/components and public/img) and confirm no sample names remain: `grep -ri "nft\|horizon\|esthera\|marketplace" src public` returns nothing (SC-009)
- [X] T116 [P] Rewrite POC-frontend/README.md: setup, env variables, scripts (`dev`, `api:types`, `test`, `e2e`) and a link to the quickstart
- [X] T117 [P] Configure the service for local runs: add `"Email": { "AppBaseUrl": "http://localhost:3000" }` to POC-backend/src/ProjectTracker.Api/appsettings.Development.json, and add a note in POC-backend/README.md that the built-in `wwwroot` pages are superseded by the web app (research R8; no source changes)
- [ ] T118 Run the full validation in quickstart.md §3 (typecheck, lint, test, build, e2e, `dotnet test`) and the §4 manual walkthrough, including "Languages" in both languages. Record the results, and check every box in specs/003-web-ui-core/checklists/requirements.md that is still valid

---

## Phase 11: Post-MVP changes (2026-12-07)

**Purpose**: Changes made after the core slice, recorded from the implemented code (spec.md
Clarifications, session 2026-12-07; research R18–R22). Service-side work for these tasks was done
under spec 002 and is not listed here.

- [X] T119 [P] Guard the `ui` store's persistence in src/stores/ui-store.ts: ignore `pt-ui` writes until `onRehydrateStorage` has run, so an early `set()` (e.g. `MobileNav` closing on mount) cannot overwrite the saved preferences; extend tests/unit/stores.test.ts. Set the list page sizes to 10 in the feature hooks (data-model.md §6, §9)
- [X] T120 [P] Add error boundaries: src/components/errors/ErrorFallback.tsx (translated `errors.errorPage` title, body, digest reference, "Try again", "Go to the dashboard"), src/app/(app)/error.tsx, src/app/(public)/error.tsx and src/app/global-error.tsx (fixed bilingual text), with the `errors.errorPage` strings in messages/en.json and messages/ar.json (research R20; FR-039)
- [X] T121 [P] Add `primereact` and build the shared src/components/ui/DataTable.tsx (PrimeReact DataTable unstyled with pass-through classes: typed columns, `dataKey`, accessible label, `dense`, server-side sort with `aria-sort`, optional pagination) and rebuild src/components/ui/Pagination.tsx on PrimeReact Paginator ("Page X of Y", Previous/Next, page links from `sm` up, hidden for one page). Replace the hand-made tables and pagers in ProjectList, ProjectTasks/TaskTable, MyTasks, AvailableTasks, MyTime, UserList and TeamDetail; update the affected flow tests (research R18; FR-040)
- [X] T122 [US8] Implement team management: hooks in src/features/teams/hooks.ts (`useTeam`, create, update, archive, add/remove member; invalidation per data-model.md §7), src/features/teams/schemas.ts, the project "Teams" tab src/features/teams/ProjectTeams.tsx (wired into ProjectDetail as `tab=teams`), src/features/teams/TeamDetail.tsx with the page src/app/(app)/teams/[teamId]/page.tsx, src/features/teams/TeamFormDialog.tsx, the archive confirmation, the capability rules `canManageTeams` / `canManageTeamMembers` in src/lib/permissions.ts with unit tests, and the `teams` strings in both catalogues (spec US8; FR-041, FR-042; data-model.md §3, §5)
- [X] T123 [US8] Use the assignable-users list for pickers: `useAssignableUsers` (`GET /api/users/assignable`, key `['users','assignable']`) in src/features/users/hooks.ts; `assigneeOptions` (Admin/PM: any active non-Admin user, TL: their team's members), `teamMemberCandidates` and the team-leader options (TeamLeader role, not on another team of the project) in src/lib/permissions.ts and TeamFormDialog; use them in AssigneeControl, TaskForm and TeamDetail; refresh project members after task and team changes; update tests/unit/permissions.test.ts (research R22; FR-017, FR-043)
- [X] T124 [US8] Team member removal flow: `canRemoveTeamMembers` (Admin/PM only); `ApiError.openTasks` read from the 409 extension member in src/lib/api/client.ts; `useRemoveTeamMember({ userId, unassign })` sending `?openTasks=unassign`; the RemoveMemberDialog in TeamDetail (also leaves the project, PM only leaves the team, leader note, open-task list, "Unassign tasks and remove"); tests/flows/team-members.test.tsx and permissions tests (FR-043; data-model.md §5)
- [X] T125 Adopt the five-status task workflow: `TASK_STATUSES`, `TASK_TRANSITIONS` and `isOpenTaskStatus` in src/lib/workflow.ts (status groups removed); override-close rule in `allowedTaskTargets`; `enums.taskStatus` reduced to New, ToDo ("To do"), Active, Resolved, Closed in both catalogues; regenerate src/lib/api/schema.d.ts; update tests/unit/workflow.test.ts, permissions tests, MSW fixtures and the US3 flow tests (data-model.md §4; FR-016)
- [X] T126 Add the status theme src/lib/status-theme.ts (colour light/dark + icon per task and project status, validated palette, CSS variables emitted from src/app/layout.tsx), rebuild `StatusBadge` on PrimeReact Tag in src/components/ui/Badge.tsx, add src/components/ui/StatusDistribution.tsx (PrimeReact MeterGroup) and use it on the dashboard Tasks card and the project overview instead of the grouped breakdown; colour "Tasks by status" and "Projects by status" bars per status (research R21; FR-046)
- [X] T127 [US7] Dashboard updates in src/features/dashboard/Dashboard.tsx, hooks.ts and src/components/charts/{BarChart,LineChart,options,types}.ts(x): remove `tasks-over-time` (hook, chart, strings, fixtures); show the personal panel (upcoming deadlines, logged time) for every role; add category/value axis titles to every chart (`dashboard.charts.<key>.categoryAxis` / `.valueAxis`); number-format only the value axis so the horizontal Workload chart no longer shows "NaN"; remove `dashboard.groups`; update tests/flows/us7-dashboard.test.tsx (research R9; FR-023)
- [X] T128 [P] [US2] [US3] Status dialogs pre-select the current status: src/features/tasks/TaskStatusControl.tsx and src/features/projects/ProjectStatusControl.tsx show "<Status> (current)" first and keep Save disabled until another status is chosen (`currentOption` strings); update the US2 and US3 flow tests (FR-012, FR-016)
- [X] T129 [US9] Add `@microsoft/signalr` and the notification bell: src/features/notifications/hooks.ts (`useInbox`, `useUnreadCount` with a 5-minute poll, `useMarkRead`, `useMarkAllRead`), src/features/notifications/NotificationBell.tsx in the app header (src/app/(app)/layout.tsx), notification query keys, and the `notifications` strings in both catalogues (FR-044)
- [X] T130 [US9] Real-time delivery: src/features/notifications/connection.ts (one shared WebSocket per tab via the `/bff/hubs/notifications` rewrite in next.config.js, cookie auth, `skipNegotiation`, capped retries, graceful handling of "Failed to start the connection", development-only warning logger) and realtime.ts (cache refresh + toast per push); replace the earlier route-handler hub proxy with the rewrite; add src/app/bff/auth/session/route.ts (refresh when `pt_at` is missing, `/api/auth/me` probe with refresh-on-401, 401 session-ended, 502 when down) with tests/unit/bff/session-route.test.ts (research R19; contracts/bff.md; FR-045)
- [X] T131 [P] Profile photo rules in src/features/profile/schemas.ts and Profile.tsx: `PHOTO_ACCEPT` (.png/.jpg/.jpeg/.webp + MIME types) on the picker, `photoProblem` (extension, MIME, 2 MB) before upload, and the service's 400 reason (`errors.file`) shown; tests/unit/photo-rules.test.ts and tests/flows/profile.test.tsx (FR-047) *(client check removed in T133)*
- [X] T133 [P] Remove the client-side photo check (`photoProblem`, `fileExtension`, `PHOTO_MAX_BYTES`, `profile.photo.errors` strings, tests/unit/photo-rules.test.ts): the service is the only validator; tests/flows/profile.test.tsx now checks that every file is uploaded and the service's reason shown (FR-047)
- [X] T134 [US9] Live comments: `watchTask` in src/features/notifications/connection.ts (join once per task per connection, rejoin after reconnect, leave on last unmount), `useTaskComments` watches its task; fake `@microsoft/signalr` in tests/signalr.ts wired in tests/setup.ts; tests/flows/live-comments.test.tsx (FR-048, research R19)
- [X] T132 Update the design documents in specs/003-web-ui-core/ (spec, data-model, plan, research, quickstart, contracts, checklist, this phase) to describe the implemented UI

**Checkpoint**: The docs match the implemented UI; US8 and US9 are covered by quickstart.md.

---

## Phase 12: Post-MVP changes (2026-12-08/09)

**Purpose**: UI changes recorded from the implemented code (spec.md Clarifications, session
2026-12-08/09; research R23–R24). Service-side work is spec 002 Phase 14 (T100–T104).

- [X] T135 [US3] Task dates not in the past: `taskSchemaFor(original)` in src/features/tasks/schemas.ts (`validation.datePast`, "today" read at validation time), used by TaskForm with the saved dates on edit; tests/unit/task-schema.test.ts (FR-050)
- [X] T136 [P] Initials from first + last name with a display-name fallback in src/features/profile/UserAvatar.tsx; `UserSummary` names and `hasPhoto` used in ProjectDetail and TeamDetail; regenerate src/lib/api/schema.d.ts; tests/unit/avatar-initials.test.ts (FR-053)
- [X] T137 [P] Two-step password change: `PasswordInput` (show/hide) in src/components/ui/Field.tsx used by SignInForm, SetPasswordForm and the profile; `PasswordSection` in src/features/profile/AccountSecurity.tsx (passwords → code step with countdown, resend, cancel; field errors for current password and code; re-sign-in via the BFF); `useRequestPasswordChangeCode`/`useChangePassword` in src/features/profile/hooks.ts; strings in both catalogues; tests/flows/profile.test.tsx and us1-sign-in.test.tsx, MSW handlers (FR-051)
- [X] T138 [US3] Comment mentions: src/lib/mentions.ts, src/features/tasks/MentionTextarea.tsx, mention chips and mentionable people in src/features/tasks/Comments.tsx, `TaskMentioned` in src/features/notifications/realtime.ts; tests/unit/mentions.test.ts and tests/flows/us3-task-detail.test.tsx (FR-049, research R23)
- [X] T139 Localization with the service: `siteLanguage` + `Accept-Language` in src/lib/bff/upstream.ts and src/app/bff/auth/login/route.ts; `LanguageSwitcher remember` calling `PUT /api/users/me/language`; Arabic name fields and language switch-on-save in src/features/profile/Profile.tsx and schemas.ts; `useNotificationText` (src/features/notifications/text.ts) used by NotificationBell and realtime toasts; `notifications.types.*` in both catalogues; tests/flows/localization.test.tsx and tests/unit/bff/api-route.test.ts (FR-052, FR-053, research R24)
- [X] T140 Update spec.md, data-model.md, research.md, quickstart.md, contracts/bff.md, contracts/ui-routes.md and the checklist to match

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T009 (template removal) comes before T010 (strict mode).
- **Foundational (Phase 2)**: depends on Setup and blocks every story.
  - Tests T014–T025 come first and must fail.
  - T031 (locale resolver) and T032 (stores) come before T039 (providers and root layout). T042 (shared catalogues) comes before any story's translation task.
  - T026 → T027 → T028 → T029 is the BFF chain.
  - T030 depends on T004 (generated types).
  - T039 depends on T030; T045 depends on T040.
- **US1 (Phase 3)**: depends on Phase 2. It also enables e2e testing for every later story,
  because they need a signed-in session.
- **US2–US7 (Phases 4–9)**: depend on Phase 2. Their flow tests (MSW) are independent of US1,
  but their e2e tests need US1.
- **Cross-story touch points**: these depend only on the files involved existing, not on the
  other story being complete.

  | Task | Story | Touches |
  |---|---|---|
  | T075 | US3 | Fills the US2 project detail's Tasks tab |
  | T084 | US4 | Adds "Take task" to the US3 TaskDetail |
  | T093 | US5 | Adds the time section to the US3 TaskDetail |
  | T108 | US7 | Links cards to the US4 and US3 lists |

  If a story is built before the story that owns the file, create a minimal placeholder file.
- **Polish (Phase 10)**: depends on every story in the release.
- **Post-MVP (Phase 11)**: built after Phases 1–10 (listed by topic, not in build order; T121 later replaced the table first built in T122). T125 (five statuses) precedes T126 (status theme) and T127 (dashboard); T129 precedes T130.

### User Story Dependencies

| Story | Priority | Depends on | Notes |
|---|---|---|---|
| US1 | P1 | Phase 2 | MVP |
| US2 | P1 | Phase 2 | E2E needs US1 |
| US3 | P1 | Phase 2 | E2E needs US1. T075 extends US2's detail page |
| US4 | P2 | Phase 2 | T084 extends US3's TaskDetail |
| US5 | P2 | Phase 2 | T093 extends US3's TaskDetail |
| US6 | P2 | Phase 2 | Fully independent; public pages only |
| US7 | P3 | Phase 2 | Card click-through targets US3 and US4 routes |

### Within Each User Story

- Tests are written first and must fail before implementation (Constitution III).
- Hooks and schemas come before components, and components before pages.
- Run the story's flow tests and e2e test at its checkpoint before moving on.

### Parallel Opportunities

- **Setup**: T005, T006 and T007 in parallel after T002. T011 runs alongside T010 if done carefully on separate files.
- **Foundational**: all tests T014–T025 in parallel. Then T031–T038 and T040–T044 in parallel with the BFF chain T026–T029.
- **Translations**: each story's translation task (marked in its phase) can be done as soon as that story's components exist. Arabic copy review (Polish) can start on any finished namespace.
- **After Phase 2**: US6 (public pages) can be built fully in parallel with US1–US5. US2, US4, US5 and US7 can run in parallel with only the touch points above to coordinate.
- **Within stories**: tasks marked [P] (hooks, schemas, standalone components) can run in parallel.

---

## Parallel Example: User Story 3

```bash
# Tests first (all [P]):
Task: "Flow tests for the task list in tests/flows/us3-task-list.test.tsx"
Task: "Flow tests for the task page in tests/flows/us3-task-detail.test.tsx"
Task: "Playwright e2e in tests/e2e/us3-tasks.spec.ts"

# Then the independent building blocks (all [P]):
Task: "Task hooks in src/features/tasks/hooks.ts"
Task: "Task zod schemas in src/features/tasks/schemas.ts"
Task: "TaskFilters in src/features/tasks/TaskFilters.tsx"
Task: "TaskTable in src/features/tasks/TaskTable.tsx"
Task: "HistoryList and Comments in src/features/tasks/"

# Then the integration, in sequence: T075 → T076 → T077 → T078
```

## Parallel Example: Foundational

```bash
# Tests (all [P]): T014 T015 T016 T017 T018 T019 T020 T021 T022 T023
# Implementation in parallel with the BFF chain (T026→T027→T028→T029):
Task: "query-keys + invalidate (T033)"   Task: "forms.ts (T034)"
Task: "dates/duration (T035)"            Task: "safe-next (T036)"
Task: "workflow.ts (T037)"               Task: "permissions.ts (T038)"
Task: "UI kit (T040)"                    Task: "QueryState (T043)"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup (the template is removed and strict TypeScript is on).
2. Phase 2 Foundational (BFF, client, libraries, UI kit, shell).
3. Phase 3 US1: sign in, silent refresh, sign out.
4. **Stop and validate**: the US1 flow tests and e2e pass, and the quickstart US1 walkthrough
   passes.

### Incremental Delivery

1. MVP (US1).
2. US2 projects, then US3 tasks. This is the first useful tracker, the "P1 complete" demo.
3. US4 my work and US5 time. These are the P2 member workflows.
4. US6 account access. After this, emailed links work end-to-end.
5. US7 dashboard (P3).
6. Phase 10 polish and the full quickstart validation.

### Single-Developer Order (recommended for this POC)

Phase 1 → Phase 2 → US1 → US2 → US3 → US5 → US4 → US6 → US7 → Polish. US5 comes before US4
because time logging is visible on the task page that US3 just built.

---

## Notes

- [P] tasks touch different files and do not depend on an incomplete task.
- Every constrained field is cited from data-model.md §5 in the schema tasks (T053, T061, T071,
  T089, T097). Session cookie fields come from §1 (T026, T047). URL state comes from §6 (T019,
  T062, T072, T083, T091, T107). Client UI state comes from §9 (T024, T032, T045), and language
  rules from §10 (T008, T025, T031, T035, T042).
- Every service integration goes through TanStack Query hooks in `src/features/*/hooks.ts`. No
  component calls the API client directly, and no server data is copied into a Zustand store
  (research R4, R14).
- All UI text comes from `messages/{en,ar}.json`, and all spacing and positioning uses logical
  utilities (research R15, R16). T012's lint rule and T025's parity test enforce this.
- The service's code must not change. If a task appears to need a service change, stop and
  record it as a follow-up in research.md instead.
- Commit after each task or logical group. Stop at any checkpoint to validate a story on its own.
