# ProjectTracker-POC

A proof-of-concept **project tracker** in the spirit of Trello and Jira, built to learn ASP.NET Core.
Organizations can create projects, organize teams, assign and track tasks, log working time, get
notified when things change, and follow progress on role-aware dashboards.

The repository holds two applications:

| Folder | What it is | Stack |
|---|---|---|
| [`POC-backend/`](POC-backend) | REST API (the "service") | ASP.NET Core 11 minimal APIs, EF Core 11 + SQLite, ASP.NET Core Identity |
| [`POC-frontend/`](POC-frontend) | Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS |

```text
Browser ──► Next.js web app (:3000) ──/bff/api/*──► ASP.NET Core API (:5112) ──► SQLite
              │  same-origin BFF keeps tokens            │  background jobs: email outbox,
              │  in HttpOnly cookies                     │  due-date reminders
```

## Features

- **Accounts:** self-registration with email activation, admin invitations, sign-in with JWT
  access + refresh tokens, lockout after repeated failures, forgot/reset password, change email,
  profile and photo (.png, .jpg, .jpeg or .webp up to 2 MB; the content must match the extension).
- **Four roles:** Admin, Project Manager, Team Leader and Member, plus project- and team-scoped
  (resource-based) authorization on every endpoint.
- **Projects:** Admin-only creation with a unique key (e.g. `WEB`), project manager assignment,
  membership, status workflow (New → Active → On Hold → Resolved → Closed), archiving.
- **Teams:** per-project teams with a team leader; a user is on at most one team per project.
  Removing someone from a team also removes them from the project (Admin/PM only; their open tasks
  must be unassigned first). Leaders can assign only within their team; Admins and PMs can assign
  any active user, who then joins the project.
- **Tasks:** keyed tasks (`WEB-1`), priority, due dates, assignment and reassignment, member
  self-assignment, status history and comments. Five statuses with a fixed workflow:
  New → To Do / Active; To Do → Active; Active → To Do / Resolved; Resolved → Closed / Active
  (reopen); Closed → Active (reopen). Admins and the project's PM can force Closed.
- **Time tracking:** log time per task, edit your own entries, personal and project time summaries.
- **Notifications:** in-app notification center with unread count, pushed live over SignalR
  (`/hubs/notifications`); comments on an open task page also update live for everyone viewing it, plus emails (assignment, invitation, password reset, due-date
  reminders…) sent through an outbox with retries.
- **Dashboard:** summary cards (with a per-status task distribution) and charts for projects/tasks
  by status and priority, workload, effort and time, all with axis titles, scoped to what the
  signed-in user may see.
- **Admin:** user management, audit log, global email settings.
- **Web UI:** English and Arabic (LTR/RTL), light/dark theme, responsive down to 360 px. Each
  status has one colour and icon used on every page (badges, distribution bars, charts); shared
  PrimeReact (v10, MIT) data tables and pager; error boundaries instead of raw errors.

## Prerequisites

- [.NET SDK 11.0.100+](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 22 LTS (or newer) and npm

## Quick start

### 1. Run the API

```bash
cd POC-backend
dotnet tool restore                      # installs dotnet-ef from .config/dotnet-tools.json

# Initial Admin account (stored in user-secrets, never committed)
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminEmail" "admin@example.test"
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminPassword" "<a strong password>"

dotnet run --project src/ProjectTracker.Api    # http://localhost:5112
```

On first start the SQLite database (`src/ProjectTracker.Api/App_Data/projecttracker.db`) is
created from the EF Core migrations, and the roles and initial Admin are seeded.

In Development:

- Swagger UI: <http://localhost:5112/swagger> (OpenAPI document at `/openapi/v1.json`)
- Health check: <http://localhost:5112/health>
- Emails are not sent; they are written as `.eml` files to
  `src/ProjectTracker.Api/App_Data/mail/`. Open them to follow activation, invitation and reset links.

### 2. Run the web app

```bash
cd POC-frontend
cp .env.example .env.local   # PT_API_BASE_URL=http://localhost:5112
npm install
npm run dev                  # http://localhost:3000
```

Sign in with the Admin account you seeded, then create users, projects, teams and tasks.

## Backend

Clean Architecture solution (`POC-backend/ProjectTracker.slnx`); layer boundaries are enforced
by architecture tests.

```text
POC-backend/
├── src/
│   ├── ProjectTracker.Api/             # minimal-API endpoints, auth policies, middleware, Program.cs
│   ├── ProjectTracker.Application/     # use-case services per feature, DTOs, access rules
│   ├── ProjectTracker.Domain/          # entities, enums, workflow rules (task/project/time log)
│   └── ProjectTracker.Infrastructure/  # EF Core + SQLite, Identity, email, background jobs, file storage
├── tests/
│   ├── ProjectTracker.UnitTests/          # domain workflows and access rules
│   ├── ProjectTracker.IntegrationTests/   # HTTP tests per user story (WebApplicationFactory)
│   └── ProjectTracker.ArchitectureTests/  # layer dependency rules
├── specs/                              # Spec Kit specs, plans, data model, OpenAPI contract
└── docs/
```

**API areas** (all under `/api`): `auth`, `users`, `projects` (with nested `members`, `teams`,
`tasks`, `time-summary`), `teams`, `tasks` (status, assignee, self-assign, history, comments,
time logs), `comments`, `time-logs`, `notifications`, `dashboard`, `admin` (audit logs, email
settings). The full contract is
[`specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml`](POC-backend/specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml).

**Configuration** (`src/ProjectTracker.Api/appsettings.json`):

| Key | Default | Purpose |
|---|---|---|
| `ConnectionStrings:Tracker` | `Data Source=App_Data/projecttracker.db;…` | SQLite database |
| `Auth:AccessTokenMinutes` / `Auth:RefreshTokenDays` | `15` / `7` | Token lifetimes |
| `Email:Mode` | `File` | `File` (write `.eml`) or `Smtp` (uses `Email:Smtp:*`) |
| `Email:AppBaseUrl` | `http://localhost:5112` (`:3000` in Development) | Base URL for links in emails |
| `Seed:AdminEmail` / `Seed:AdminPassword` | empty | Initial Admin, created only when no Admin exists |
| `Cors:AllowedOrigins` | `[]` | Allowed browser origins (the web app uses the BFF, so none are needed locally) |
| `Realtime:AllowedOrigins` | `[]` (`http://localhost:3000` in Development) | Origins allowed to open the notifications hub with the `pt_at` cookie (`Realtime:AccessTokenCookie`) |
| `BackgroundJobs:Enabled` | `true` | Email outbox dispatcher and due-date reminder job |

**Common commands** (from `POC-backend/`):

```bash
dotnet build ProjectTracker.slnx
dotnet test ProjectTracker.slnx
dotnet ef migrations add <Name> --project src/ProjectTracker.Infrastructure --startup-project src/ProjectTracker.Api --output-dir Persistence/Migrations
```

The API also serves basic fallback pages (`/login.html`, `/register.html`, `/activate.html`)
for poking at it without the web app.

## Frontend

```text
POC-frontend/src/
├── app/
│   ├── (public)/   # sign-in, register, activate, forgot/reset password, confirm email
│   ├── (app)/      # dashboard, projects, tasks, my tasks, available tasks, my time, profile, admin/users
│   └── bff/        # same-origin BFF: auth (login/logout) and /bff/api/* proxy to the service
├── features/       # one folder per area: hooks, zod schemas, components
├── components/     # ui/ (design system), shell/ (layout, nav, theme, language), charts/ (ApexCharts)
├── lib/            # typed API client (openapi-fetch), BFF helpers, permissions, dates, URL state
├── stores/         # Zustand stores
└── i18n/           # next-intl locale resolution
messages/           # en.json, ar.json
```

Key libraries: TanStack Query (server state), Zustand (UI state), next-intl, react-hook-form + zod,
openapi-fetch with types generated from the backend contract, ApexCharts. Tests use Vitest,
Testing Library and MSW; end-to-end tests use Playwright.

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm test` | Unit and flow tests (no backend needed) |
| `npm run e2e` | Playwright against a running app and API |
| `npm run api:types` | Regenerate API types from the backend OpenAPI contract |

Environment variables and end-to-end test settings are described in
[`POC-frontend/README.md`](POC-frontend/README.md).

## Documentation

- [`POC-backend/README.md`](POC-backend/README.md) — full product requirements and technical specification
- [`POC-backend/specs/002-project-tracker-mvp`](POC-backend/specs/002-project-tracker-mvp) — API MVP: spec, plan, data model, contract, [quickstart](POC-backend/specs/002-project-tracker-mvp/quickstart.md)
- [`POC-backend/specs/003-web-ui-core`](POC-backend/specs/003-web-ui-core) — web UI: spec, plan, BFF and route contracts, [quickstart](POC-backend/specs/003-web-ui-core/quickstart.md)
- [`POC-frontend/README.md`](POC-frontend/README.md) — web app details

## Purpose

This project is for ASP.NET Core learning purposes and is not intended for production use.
