# Project Tracker API — run guide

The product specification is the repository [README.md](../README.md). The implemented feature
is specified in [specs/002-project-tracker-mvp](../specs/002-project-tracker-mvp/spec.md). This page
covers setting it up, running it and testing it. For the end-to-end checks, see
[quickstart.md](../specs/002-project-tracker-mvp/quickstart.md).

## What is here

| Path | Contents |
|------|----------|
| `src/ProjectTracker.Domain` | Entities, enums, workflow rules (`Specifications/`), `Result`/`Error` |
| `src/ProjectTracker.Application` | Feature services and DTOs (`Features/<Feature>/`), abstractions Infrastructure implements |
| `src/ProjectTracker.Infrastructure` | EF Core + SQLite, migrations, ASP.NET Core Identity (bearer tokens), email, background jobs, file storage |
| `src/ProjectTracker.Api` | ASP.NET Core 11 Minimal API endpoints, middleware, composition root (`Program.cs`) |
| `tests/ProjectTracker.UnitTests` | xUnit unit tests for Domain rules and Application access rules |
| `tests/ProjectTracker.IntegrationTests` | xUnit HTTP tests (`WebApplicationFactory`, temp SQLite file per test class) |
| `tests/ProjectTracker.ArchitectureTests` | Layer dependency rules (Domain ← Application ← Infrastructure ← Api) |
| `ProjectTracker.slnx` | Solution containing those seven projects; shared settings in `Directory.Build.props` |
| `specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml` | REST contract (also served live at `/openapi/v1.json`) |

The API only: there is no UI. Every route is under `/api`, except `/health` and `/openapi/v1.json`.

## Prerequisites

- .NET SDK 11.0.100 or later (`dotnet --list-sdks`)
- `dotnet tool restore` installs the local `dotnet-ef` (needed only to add migrations)

## Configure secrets (never commit them)

The first Admin is seeded on startup from configuration. Set it with user-secrets (development) or environment variables:

```powershell
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminEmail" "admin@example.test"
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminPassword" "<a strong password>"
# environment-variable form: Seed__AdminEmail / Seed__AdminPassword
```

Seeding runs only when no active Admin exists. Other accounts are created in one of two ways:

- **Self-registration.** Open `/register` (or call `POST /api/auth/register`) with your first name,
  last name and email. The response is always `202`, whether or not the email is already
  registered. New accounts get the **Member** role and receive an activation email.
- **Admin invitation.** An Admin calls `POST /api/users` (any role).

Either email links to `/activate?email=…&token=…` (valid 72 h, single use). That page sets the
password through `POST /api/auth/activate`, then sends the user to `/login`. If an account was never
activated, registering again sends a new link.

The `/register`, `/activate` and `/login` pages are plain HTML in `wwwroot/`. A separate front end can
replace them: set `Email:AppBaseUrl` to its address, give it its own `/activate` route, and have that
route call the same API.

## Email

| Setting | Default | Notes |
|---------|---------|-------|
| `Email:Mode` | `File` | `File` writes `.eml` files to `Email:FileDirectory` (default `App_Data/mail`); `Smtp` sends via MailKit |
| `Email:AppBaseUrl` | `http://localhost:5090` | Base of links in emails (invitation, reset, email change, tasks) |
| `Email:Smtp:Host/Port/UseStartTls/UserName/Password` | empty | Put credentials in user-secrets or environment variables (`Email__Smtp__Password`) |

Emails are queued in an outbox inside the same transaction as the business change. A background
dispatcher delivers them every 10 s and retries with backoff (10 s × 2ⁿ, 5 attempts), so an email
outage never fails a user action. Admins can disable the non-essential categories
(`DueDateReminder`, `ProjectMembership`) with `PUT /api/admin/email-settings`. Invitation,
password reset, email change and task (re)assignment emails cannot be disabled.

## Run

```powershell
dotnet build ProjectTracker.slnx
dotnet run --project src/ProjectTracker.Api --urls http://localhost:5090
```

On first run, migrations create `src/ProjectTracker.Api/App_Data/projecttracker.db` (SQLite in WAL
mode) and seed the Admin. `App_Data/` holds the database, `.eml` files and uploaded profile
photos (`Files:PhotoDirectory`, default `App_Data/uploads/photos`). It is git-ignored.

Sign in with `POST /api/auth/login` (`{ "email", "password" }`). Send the returned `accessToken`
as `Authorization: Bearer <token>`. Access tokens last 15 minutes; renew them with
`POST /api/auth/refresh`. Five failed sign-ins lock an account for 15 minutes.

Background jobs (the outbox dispatcher and the hourly due-date reminder) can be turned off with
`BackgroundJobs:Enabled=false`.

## Test

```powershell
dotnet test ProjectTracker.slnx                                  # everything (~20 s)
dotnet test ProjectTracker.slnx --filter Category!=Performance   # skip the 10k-task performance suite
dotnet test ProjectTracker.slnx --filter Category=Performance    # only SC-004/SC-005 timings
```

The tests replace the clock with a controllable `TestClock`, so token expiry, the 15-minute
comment window, the 7-day time-log window and lockout can be tested by advancing time. They also
capture emails in memory, disable background jobs and capture logs; one assertion checks that no
reset token is ever logged.

## Behaviour notes

- **Visibility.** A project that is out of your scope returns `404`. An action you may not perform on
  a visible resource returns `403`. Errors use RFC 9457 Problem Details with camelCase field names
  and a `traceId`.
- **Concurrency.** Projects, teams and tasks carry `version`. Send it back on updates; a stale value returns `409`.
- **Dashboard filters.** `projectId`, `teamId`, `assigneeId`, `status` and `priority` narrow every card
  and chart. The date range (`from`/`to`, default: the last 30 days) narrows the time-based metrics:
  tasks over time, logged minutes and the time summary. Status counts always show current state.
- **Dates.** Instants are UTC (ISO 8601). Task due dates and time-log work dates are calendar dates.
  Users have no time zone setting: "future work date" means after today's UTC date. Clients
  convert to local time for display.

## Adding a migration

```powershell
dotnet tool run dotnet-ef migrations add <Name> --project src/ProjectTracker.Infrastructure --startup-project src/ProjectTracker.Api --output-dir Persistence/Migrations
```

Delete the `design-time.db*` files it leaves in `src/ProjectTracker.Api`. To check that the model
and the migrations agree:

```powershell
dotnet tool run dotnet-ef migrations has-pending-model-changes --project src/ProjectTracker.Infrastructure --startup-project src/ProjectTracker.Api
```
