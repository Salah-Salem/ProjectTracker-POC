# Research: Project Tracker MVP

Every Technical Context item is resolved below. Each entry: **Decision / Rationale /
Alternatives considered**. The README (§1.2, §8, §17) is treated as *suggestions*; the
constitution (v1.0.0) is binding.

## R1. Runtime version
- **Decision**: `net11.0` (ASP.NET Core 11, EF Core 11.0.0).
- **Rationale**: Constitution mandates .NET 11. README asks for "current supported LTS"
  (.NET 10), but .NET 11 STS and .NET 10 LTS are both supported until Nov 2028 (STS support is
  24 months), so the README's intent (a supported runtime) is met without a constitution change.
  The SDK 11.0.100 and runtime 11.0.0 are installed.
- **Alternatives**: `net10.0` — runtime 10.0.15 is installed and would satisfy the README
  literally, but would violate the constitution for no practical gain.

## R2. Solution shape
- **Decision**: One API project `src/ProjectTracker.Api` organized by vertical feature folders
  (`Features/Projects`, `Features/Tasks`, …) plus `Domain/` and `Infrastructure/` folders, and
  one test project `tests/ProjectTracker.Tests` with `Unit/` and `Integration/` folders. Its
  own solution file `ProjectTracker.slnx`.
- **Rationale**: Constitution I (Simplicity First) forbids extra assemblies unless a requirement
  needs them. README §8's four-project layout is "suggested"; folder boundaries give the same
  separation (thin endpoints → feature services → domain rules) without cross-project plumbing.
  Business rules live in services/domain classes, never in endpoint lambdas (README §8 intent).
- **Superseded 2026-12-05** (constitution 2.0.0): the solution now uses README §8's four projects
  (Domain, Application, Infrastructure, Api) and three test projects (Unit, Integration,
  Architecture); see plan.md "Project Structure". Feature services and their behavior are unchanged.
- **Alternatives**: Api/Application/Domain/Infrastructure projects (README §8) — rejected per
  Constitution I; can be split later because folders already mirror those layers.

## R3. Endpoint style
- **Decision**: Minimal APIs with `MapGroup` per feature and `TypedResults`.
- **Rationale**: Constitution Technology Constraints. Route groups give per-feature auth
  policies and OpenAPI tags just like controllers.
- **Alternatives**: MVC controllers (README §8) — rejected per constitution.

## R4. Authentication for an API-only product
- **Decision**: ASP.NET Core Identity (`AddIdentityApiEndpoints<AppUser>` for the user store,
  password hashing, lockout and token providers) with the built-in **bearer token** scheme
  (`IdentityConstants.BearerScheme`, access token 15 min, refresh token 7 days). Custom
  `/api/auth/*` endpoints; `MapIdentityApi()` is **not** used because it exposes public
  `/register` (violates FR-004) and its own response shapes.
- **Rationale**: API-only clients (Clarification Q1) need tokens rather than cookies; this avoids
  CSRF concerns and JWT signing-key management while staying fully inside Identity.
- **Deactivation**: a per-request check (`ActiveUserMiddleware`) rejects tokens of inactive users
  (cached 30 s); deactivation and password change also update the security stamp so refresh
  fails. Logout updates the security stamp (invalidates refresh tokens); the client drops the
  access token.
- **Alternatives**: JWT bearer (`Microsoft.AspNetCore.Authentication.JwtBearer`) — extra package
  and key management; cookies — unsuitable for non-browser clients and need CSRF protection.

## R5. Invitation, reset and email-change tokens
- **Decision**: Identity token providers: default provider for email-change confirmation; a
  `DataProtectorTokenProvider` named **"PasswordReset"** with 60-minute lifespan; a second one
  named **"Invitation"** with 72-hour lifespan. Invitation acceptance = set password + confirm
  email. Tokens are single-use because they embed the security stamp, which changes on success.
- **Rationale**: Meets FR-004, FR-007, SC-006 with Identity primitives (README §4.9 security).
- **Alternatives**: Custom token table — more code, same guarantees.

## R6. Authorization model
- **Decision**: Two layers. (1) Policies: `Authenticated` (fallback policy, every endpoint) and
  `AdminOnly` (role). (2) Resource checks in a single `AccessService` that loads the caller's
  *project context* (`IsAdmin`, `IsProjectManager`, `TeamLeaderOf[]`, `IsMember`) and exposes
  intent-named checks (`CanManageProject`, `CanAssign(task, assignee)`, `CanChangeStatus`, …).
  Out-of-scope reads return **404** (spec edge case). Rules are unit-tested directly.
- **Rationale**: Every rule from README §3 lives in one tested place (FR-008, SC-003);
  "the more restrictive rule wins" is natural when each check combines role and resource.
- **Alternatives**: `IAuthorizationHandler` per requirement — works, but spreads rules across
  many classes and requires loading resources twice; rejected for simplicity.

## R7. Persistence and SQLite specifics
- **Decision**: EF Core 11 + SQLite with **migrations** applied at startup (`Database.Migrate()`),
  connection string `Data Source=App_Data/projecttracker.db;Foreign Keys=True;Default Timeout=30`
  and `PRAGMA journal_mode=WAL` at startup. EF tools installed as a **local tool**
  (`dotnet-ef` 11.0.0 in `.config/dotnet-tools.json`; the global tool is 10.0.0).
- **Rationale**: README §6.3/§16 require migrations; Constitution "schema created on startup" is
  satisfied because migrations run at startup. `Foreign Keys=True` enforces FKs (verified by a
  test). `Default Timeout` makes Microsoft.Data.Sqlite retry on `SQLITE_BUSY` (bounded retry,
  README §6.3). WAL lets readers proceed during writes.
- **SQLite type constraints** (drive the data model):
  - `DateTimeOffset` cannot be ordered/compared in SQL on SQLite → all instants are `DateTime`
    stored as UTC with a converter that sets `Kind=Utc` on read.
  - Calendar dates (due date, work date, start/target dates) are `DateOnly`.
  - No `decimal` aggregation on SQLite → effort is **integer minutes** (README §6.3).
  - No `rowversion` → optimistic concurrency via an integer `Version` concurrency token
    incremented on every update (FR-037), sent by clients in update bodies.
- **Alternatives**: `EnsureCreated()` — cannot evolve schema; SQL Server (README §17) —
  contradicts README §1.2/§6.3 and needs an install.

## R8. Task keys and race conditions
- **Decision**: `Project.NextTaskNumber` incremented in the same transaction that inserts the
  task (`Project.Version` concurrency token guards it; unique index on `Task.Key`). Self-assign
  uses a single conditional `ExecuteUpdate` (`WHERE AssigneeId IS NULL AND AllowSelfAssignment`);
  1 row affected = success, 0 = 409 "no longer available" (Story 4 scenario 3).
- **Rationale**: Atomic under SQLite's serialized writes; no locks held across requests.

## R9. Notifications, email outbox and background work
- **Decision**: Feature services call `NotificationService` and `EmailOutbox.Enqueue(...)`, which
  only **add** rows to the current `DbContext`; the business change, notifications and outbox
  rows commit in one `SaveChanges` (README §4.8). A `BackgroundService` **OutboxDispatcher**
  polls every 10 s, sends pending emails, retries with exponential backoff up to 5 attempts and
  records status/last error. A second `BackgroundService` **DueDateReminderJob** runs hourly and
  creates at most one reminder per task per UTC day, enforced by a unique index
  (`TaskId`, `ReminderDate`) on a `DueReminder` table — idempotent under retries.
- **Rationale**: Never sends email inside a transaction; actions succeed when email is down
  (SC-007); idempotent processing. Hosted services avoid a Hangfire dependency (Constitution I).
- **Alternatives**: Hangfire (README §1.2) — extra storage tables and dependency; sending
  synchronously — violates README §4.8.

## R10. Email delivery
- **Decision**: `IEmailSender` with two implementations: `FileEmailSender` (default; writes
  `.eml` files to `App_Data/mail/` for local runs) and `SmtpEmailSender` (MailKit, enabled via
  `Email:Mode=Smtp` with host/port/credentials from user-secrets or environment variables).
  HTML templates are embedded resources rendered with simple `{{placeholder}}` substitution and
  HTML encoding. Tests use an in-memory capturing sender.
- **Rationale**: Constitution forbids required external services; the file sender makes the
  flows observable offline. README §4.9 provider choice remains a config switch.
- **Alternatives**: SendGrid SDK — external service; `System.Net.Mail.SmtpClient` — Microsoft
  recommends MailKit instead.

## R11. Validation and errors
- **Decision**: Built-in Minimal API validation (`AddValidation()`) for shape rules on request
  DTOs; business-rule failures throw nothing — services return a small `Result` that endpoints
  map to Problem Details: 400 validation (camelCase field keys, same normalization as feature
  001), 403 for *in-scope but not permitted* actions (e.g., a Member assigning a task in their
  own project), 404 for out-of-scope or missing, 409 for conflicts (duplicate key/membership,
  stale `version`, self-assign race, closing a project with open tasks). Unhandled exceptions
  → generic 500 via `UseExceptionHandler`, logged with the trace id (correlation id).
- **Rationale**: Constitution IV; consistent with feature 001.

## R12. Rate limiting and security headers
- **Decision**: Built-in `RateLimiter`: fixed window 10 requests/minute per client IP on
  `/api/auth/login`, `/forgot-password`, `/reset-password`, `/accept-invitation`. HTTPS
  redirection + HSTS outside Development. CORS policy reads allowed origins from config (none by
  default). Logging filters never log request bodies on `/api/auth/*`.
- **Rationale**: README §9; FR-006, FR-034.

## R13. Files (profile photos)
- **Decision**: Stored under `App_Data/uploads/photos/{userId}.{ext}` (outside any web root);
  accepted only if the first bytes match JPEG/PNG/WebP signatures and size ≤ 2 MB; client file
  name and MIME type are ignored. Served through authorized `GET /api/users/{id}/photo`.
- **Rationale**: README §4.2/§4.6 file rules; attachments are deferred, photos are in scope.

## R14. Dashboard aggregation
- **Decision**: One `DashboardService` builds a scoped `IQueryable<WorkTask>` /
  `IQueryable<Project>` from the caller's access context and filters, then runs `GroupBy`/`Count`/
  `Sum` in SQL. Status grouping is a single static map (`StatusGroups`) used by every metric.
  Time series group by `CreatedAt.Date` / `ResolvedAt.Date` (translated to SQLite `date()`).
- **Rationale**: FR-035, SC-004; README §4.10 "server-side aggregation".

## R15. Time zones
- **Decision** (revised by change request): users have no stored time zone. The API returns UTC
  instants (ISO 8601 `Z`) and calendar dates; clients localize. "Today" for future-date checks on
  time logs is the UTC calendar date.
- **Rationale**: Simpler model; display is a client concern.

## R16. Testing approach
- **Decision**: xUnit; `Integration/` tests use `WebApplicationFactory<Program>` with a temp
  SQLite file per fixture (migrations applied), a stepping `TimeProvider`, a capturing email
  sender, background services disabled and invoked explicitly by tests. A `TestUsers` helper
  seeds users per role and logs in to obtain bearer tokens. `Unit/` tests cover `AccessService`,
  `TaskWorkflow`, `ProjectWorkflow`, time-log validation and `StatusGroups`.
- **Rationale**: Constitution III (integration tests first, per story); README §13 lists unit
  and security tests, all mapped to SC-003/SC-008.

## R17. API documentation
- **Decision**: Built-in `AddOpenApi()` with a bearer security scheme; document at
  `/openapi/v1.json`. No Swagger UI package (Constitution I); any OpenAPI viewer can load it.
- **Rationale**: Constitution II; README "Swagger / OpenAPI" is satisfied by the document.
