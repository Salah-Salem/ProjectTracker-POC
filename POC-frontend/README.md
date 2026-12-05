# Project Tracker — Web

The Next.js web app for the Project Tracker service in [`../POC-backend`](../POC-backend).
Spec, plan and validation guide: [`specs/003-web-ui-core`](../POC-backend/specs/003-web-ui-core)
([quickstart](../POC-backend/specs/003-web-ui-core/quickstart.md)).

## Stack

- Next.js 16 (App Router, Turbopack, `src/proxy.ts`), React 19, TypeScript (strict)
- Tailwind CSS 3 with logical utilities only (RTL-safe)
- TanStack Query v5 for server state, Zustand v5 for client UI state
- next-intl (English and Arabic, LTR and RTL); react-hook-form + zod for forms
- openapi-fetch with types generated from the service's OpenAPI contract
- ApexCharts on the dashboard
- Vitest, Testing Library and MSW for flow tests; Playwright for end-to-end tests

## Getting started

```bash
cp .env.example .env.local   # then adjust if needed
npm install
npm run dev                  # http://localhost:3000
```

Run the service as well (from `../POC-backend`):

```bash
dotnet run --project src/ProjectTracker.Api   # listens on http://localhost:5112
```

The browser only talks to this app. Requests to `/bff/api/*` are forwarded to the service by a
same-origin BFF, which keeps the tokens in HttpOnly cookies (`pt_at`, `pt_rt`). In Development,
the service's `Email:AppBaseUrl` is `http://localhost:3000`, so email links open this app.
Emails are written as `.eml` files under `POC-backend/src/ProjectTracker.Api/App_Data/mail/`.

## Environment variables

All variables are server-only; none are exposed to the browser.

| Variable | Default | Purpose |
|---|---|---|
| `PT_API_BASE_URL` | `http://localhost:5112` | Origin of the Project Tracker service |
| `PT_COOKIE_SECURE` | `true` unless `NODE_ENV=development` | `Secure` flag on the session cookies |

End-to-end tests only:

| Variable | Purpose |
|---|---|
| `PT_WEB_URL` | App under test (default `http://localhost:3000`) |
| `PT_E2E_EMAIL`, `PT_E2E_PASSWORD` | Admin account (required) |
| `PT_E2E_PM_EMAIL`, `PT_E2E_PM_PASSWORD` | Project manager account (optional; its suites skip without it) |
| `PT_E2E_MEMBER_EMAIL`, `PT_E2E_MEMBER_PASSWORD` | Member account (optional) |
| `PT_E2E_MAIL_DIR` | Where the service writes `.eml` files (default: the path above) |

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (including the logical-properties rule for RTL) |
| `npm test` | Unit and flow tests (Vitest + MSW; no service needed) |
| `npm run e2e` | Playwright against a running app and service (desktop and 360 px) |
| `npm run api:types` | Regenerates `src/lib/api/schema.d.ts` from the service contract |
| `npm run format` | Prettier |

## Structure

```text
src/
├── app/
│   ├── (public)/     # sign-in, register, activate, reset/forgot password, confirm email
│   ├── (app)/        # signed-in shell: dashboard, projects, tasks, my work, my time, profile, admin/users
│   └── bff/          # same-origin BFF route handlers (auth + API proxy)
├── features/         # one folder per area: hooks, schemas and components
├── components/       # ui/ (design-system pieces), shell/ (layout), charts/
├── lib/              # api client, BFF helpers, permissions, workflow, dates, forms, URL state
├── stores/           # Zustand stores (theme, toasts, session)
├── i18n/             # locale resolution for next-intl
└── proxy.ts          # optimistic redirect to sign-in for anonymous visitors
messages/             # en.json and ar.json (kept in parity by a test)
tests/                # flows/, unit/, e2e/, msw/
```

## Languages

The language comes from the `pt_locale` cookie, then the browser's `Accept-Language`, then
English. Switching language rewrites `<html lang dir>` without a reload. Every UI string lives in
`messages/{en,ar}.json`; `tests/unit/i18n.test.ts` fails when keys or ICU arguments differ between
the two, or when an Arabic value is an untranslated copy of the English one.
