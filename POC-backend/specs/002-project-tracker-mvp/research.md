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
- **Revised 2026-12-07** (R20): the client file name's extension is now checked as well (it is
  still never used as a path) and must agree with the content signature.

## R14. Dashboard aggregation
- **Decision**: One `DashboardService` builds a scoped `IQueryable<WorkTask>` /
  `IQueryable<Project>` from the caller's access context and filters, then runs `GroupBy`/`Count`/
  `Sum` in SQL. Status grouping is a single static map (`StatusGroups`) used by every metric.
  Time series group by `CreatedAt.Date` / `ResolvedAt.Date` (translated to SQLite `date()`).
- **Rationale**: FR-035, SC-004; README §4.10 "server-side aggregation".
- **Revised 2026-12-06/07**: the `tasks-over-time` series (created/completed per day) was removed;
  the only remaining time series is `time-summary` (logged minutes per work date). Scopes: Admin =
  system; PM = projects they manage plus tasks/time logs assigned to or logged by them anywhere;
  Team Leader = their teams' tasks plus their own; Member = own tasks and time. Every role's
  project scope also includes projects they work on (active membership or an assigned task), and
  the summary's `upcomingDeadlines` (own open tasks due within 7 days) and `loggedMinutesInRange`
  (own time only) are computed for every role, not just Members. `StatusGroups` was deleted
  (R21): cards and `tasks-by-status` count each status separately in `TaskWorkflow.Ordered`.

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
  `TaskWorkflow`, `ProjectWorkflow`, time-log validation and `StatusGroups` (those tests were deleted
  with `StatusGroups` itself on 2026-12-07, R21). Real-time pushes are tested with the SignalR
  .NET client against the test server (R18).
- **Rationale**: Constitution III (integration tests first, per story); README §13 lists unit
  and security tests, all mapped to SC-003/SC-008.

## R17. API documentation
- **Decision**: Built-in `AddOpenApi()` with a bearer security scheme; document at
  `/openapi/v1.json`. No Swagger UI package (Constitution I); any OpenAPI viewer can load it.
- **Rationale**: Constitution II; README "Swagger / OpenAPI" is satisfied by the document.

## R18. Real-time notification transport (2026-12-06)
- **Decision**: ASP.NET Core SignalR (shared framework, no extra server package) with one
  server → client hub, `NotificationHub` at `/hubs/notifications` (`[Authorize]`,
  `CloseOnAuthenticationExpiration = true`), strongly typed client method
  `NotificationReceived(NotificationResponse)`; JSON protocol with string enums to match the REST
  contract. Connections are addressed by user id (NameIdentifier claim), so every open tab of the
  recipient gets the push. Pushing is done by `RealtimeNotificationInterceptor`, an EF Core
  `SaveChangesInterceptor` registered on `AppDbContext`: it captures added `Notification` rows when
  a save starts and sends them only after the save succeeds (cleared on failure); push errors are
  logged and never fail the request. Feature services are unchanged — they still only add rows (R9).
- **Rationale**: FR-039; a push never announces a rolled-back change; the stored row remains the
  source of truth and the inbox REST endpoints recover anything missed. Closing at token expiry
  means a deactivated user or ended session loses the stream within one access-token lifetime.
- **Alternatives**: polling only (the original README §17 Q9 default) — slower feedback; Server-Sent
  Events — would need hand-written fan-out and reconnection; publishing from
  `NotificationPublisher` before save — could push notifications whose transaction fails.
- **Note**: the hub is not a REST endpoint, so it is not listed in
  `contracts/project-tracker-api.yaml`.
- **Revised 2026-12-07 (live comments, FR-041)**: the hub also takes client calls
  `WatchTask(taskId) → bool` and `UnwatchTask(taskId)`. `WatchTask` reuses `AccessService` (built
  from the connection's user, whose role `ActiveUserMiddleware` refreshed on the connect request)
  and joins the SignalR group `task:{id}` only when the caller can see the task. The interceptor,
  renamed `RealtimeInterceptor`, also records the task id of every added/modified/deleted
  `TaskComment` (soft delete is a modification) and, after the save, sends
  `CommentsChanged(taskId)` to that group. Only the id is sent because `CommentResponse.CanEdit` is
  per viewer; clients refetch over REST. Someone who loses access while watching gets at most a bare
  task id, and their refetch is refused. Tests: `Notifications/RealtimeCommentTests.cs`.

## R19. Hub authentication from the browser (2026-12-06)
- **Decision**: The hub uses the same bearer scheme as the API. Non-browser clients send
  `Authorization: Bearer`. For the web app, the BFF proxies `/bff/hubs/*` to `/hubs/*` (WebSocket
  upgrade), and `HubCookieAuthentication` (bearer `OnMessageReceived` event) accepts the BFF's
  httpOnly access-token cookie as the token — only on `/hubs` paths, only when no Authorization
  header is present, and only when the `Origin` header is in `Realtime:AllowedOrigins` (default:
  the origin of `Email:AppBaseUrl`). Cookie name `Realtime:AccessTokenCookie` (default `pt_at`).
- **Rationale**: the browser never holds a token; the Origin check blocks cross-site WebSocket
  hijacking; limiting it to hub paths keeps REST endpoints header-only.
- **Alternatives**: `access_token` query string (SignalR default for WebSockets) — would expose the
  token to the browser and to logs; cookie authentication scheme — a second scheme for one path.

## R20. Profile photo validation (2026-12-07)
- **Decision**: One `PhotoRules` class (Application/Abstractions/FileStorage) holds the rules and
  messages: a file is required ("A photo file is required."); the client file name must end in
  .png, .jpg, .jpeg or .webp, any case ("Only .png, .jpg, .jpeg or .webp files are accepted.");
  not empty ("The file is empty."); at most 2 MB ("The photo must be 2 MB or smaller."); content
  signature must be PNG/JPEG/WebP ("The file is not a valid PNG, JPEG or WebP image.") and match
  the extension, with .jpg/.jpeg both meaning JPEG ("The file's content does not match its
  extension."). Checked in that order (extension first because it costs nothing); all failures are
  400 on the `file` field. Stored name stays `{userId}.{ext}` (R13).
- **Rationale**: the extension alone proves nothing, so content is always checked, and requiring
  both to agree rejects renamed files.
- **Alternatives**: trusting the client MIME type — client-controlled; content-only (previous R13
  behaviour) — accepted names that lie about the type.

## R21. Task status unification (2026-12-07)
- **Decision**: Five statuses `New=0, ToDo=1, Active=2, Resolved=5, Closed=6` with explicit numbers
  (stored as integers). InProgress (2) became Active; retired InReview (3), Blocked (4) and
  Reopened (7) are never reused. Transitions: New → ToDo/Active; ToDo → Active; Active →
  ToDo/Resolved; Resolved → Closed/Active; Closed → Active; Admin/PM override to Closed kept.
  Reopening (non-open → open) clears ResolvedAt. `StatusGroups` is deleted; counts and the
  `tasks-by-status` chart use `TaskWorkflow.Ordered`. Project `taskCounts` and dashboard task cards
  expose `toDo` and no longer expose `blocked`. Data migration `20261207120000_UnifyTaskStatuses`
  maps 3, 4, 7 → 2 in `Tasks` and `TaskStatusHistory` and deletes history rows that became
  Active → Active; Down is a no-op (the mapping cannot be undone, and 2 is still valid in the old
  enum).
- **Rationale**: a simpler fixed workflow; each status maps to one card/bar, so the grouping layer
  (New + To Do, In Progress + In Review + Blocked + Reopened) is no longer needed, and a "reopen"
  is just a move back to Active.
- **Alternatives**: renumbering the enum 0–4 — would corrupt stored data without a full remap;
  keeping the retired values as hidden statuses — kept the complexity the change removes.

## R22. Assignment and team-membership rules (2026-12-06/07)
- **Decision**: Admins and the project's PM may assign a task to, add to a team, or make team
  leader any active user; a non-member joins the project in the same save via
  `MembershipService.EnsureMemberAsync` (notification, membership email and audit as for a normal
  add). Team Leaders assign only to members of the task's team and add only existing project
  members to their own team. `GET /api/users/assignable` (Admin or ProjectManager role) lists
  active non-Admin users with their role for the picker. A user is on at most one non-archived
  team per project (leaders included; 409 naming the other team). Removing a team member is
  Admin/PM only and also removes the user from the project through `MembershipService.LeaveProjectAsync`
  (same open-task 409 with an `openTasks` extension of `{id, key, title}` unless
  `openTasks=unassign`); the project's own PM only leaves the team.
- **Rationale**: managers can staff a task or team in one step; Team Leaders still cannot grow the
  project (FR-014/FR-015); one team per project keeps team workload and leader scope unambiguous.
- **Alternatives**: requiring a separate "add to project" call first (original rule) — extra step
  with no added safety, since only managers can do it anyway.

## R23. Task dates not in the past (2026-12-08)
- **Decision**: `TaskService.ValidateFieldsAsync` takes the task being edited (`existing`). A start
  or due date before UTC today is refused (`startDate` / `dueDate` field errors) only when it is
  set on create or differs from the stored value; "due before start" is checked only when the due
  date has no error yet. The web form applies the same rule (`taskSchemaFor(original)`), reading
  "today" at validation time.
- **Rationale**: stops new work being planned in the past while letting users edit the title or
  assignee of a task whose dates have already passed.
- **Alternatives**: refusing every past date (blocks editing old tasks); client-only check (the
  service must stay authoritative).

## R24. User references carry names and photo flag (2026-12-08)
- **Decision**: `UserSummary` = `id, displayName, email, firstName, lastName, hasPhoto`, built by
  `UserSummary.From` or in projections (teams, time summary, assignable users). Clients build
  initials from first + last name, falling back to the display name's first two words.
- **Rationale**: avatars and initials everywhere without a request per user.
- **Alternatives**: a separate user lookup per reference (N+1 requests).

## R25. Two-step password change (2026-12-09)
- **Decision**: `POST /api/auth/change-password/code` (current password → 202 `{ expiresAt }`) and
  `POST /api/auth/change-password` (`currentPassword`, `newPassword`, `code`), both rate limited.
  The code is `RandomNumberGenerator.GetInt32(0, 1_000_000)` as six digits, stored as an Identity
  password hash in `PasswordChangeCode` with a 5-minute lifespan; a new request deletes older codes.
  A wrong code increments `FailedAttempts` (5 → unusable); success sets `UsedAt`, rotates the
  security stamp (other sessions' refresh tokens stop working) and clears the active-user cache. A
  password that fails the policy leaves the code valid so the user can retry. The email uses the
  essential `PasswordChangeCode` category, whose payload is cleared after sending.
  `PasswordChangeCodeCleanupJob` (every minute) deletes expired, used and locked codes.
- **Rationale**: a stolen session alone can no longer change the password; the user must also
  control the mailbox. Hashing and short lifetime limit the value of a leaked database row.
- **Alternatives**: TOTP / authenticator apps (MFA is deferred); a link instead of a code (the user
  would leave the page mid-flow); storing the code in plain text or in memory (not safe, not
  shared across instances).

## R26. Comment mentions (2026-12-09)
- **Decision**: Mentions are stored inline in the comment as `@[Display Name](userId)`; no new
  table. `CommentMentions` (generated regex) extracts distinct ids and renders plain `@Name` text
  for notification snippets. `CommentService` filters ids to users who can see the task (active,
  active project member or the project's PM), sends `TaskMentioned` to them, and removes them from
  the normal `TaskCommented` recipients; on edit only `after − before` ids are notified. The web
  editor shows `@Name`, suggests project members as the user types `@`, and converts back to the
  markup on submit.
- **Rationale**: the comment stays self-describing (names render even if a user is later
  renamed or removed), and server-side filtering prevents a mention from leaking a task.
- **Alternatives**: a `CommentMention` join table (extra writes for no current query need);
  plain `@Name` text (ambiguous between users with the same name).

## R27. Localized emails and notifications (2026-12-09)
- **Decision**: `AppLanguages` (`en`, `ar`) in Domain; `IRequestLanguage` (Infrastructure
  `HttpRequestLanguage`) reads the request's `Accept-Language`, which the web BFF sets to the
  site's language (cookie first). `AppUser.PreferredLanguage` is updated at registration,
  sign-in and `PUT /api/users/me/language`. `EmailOutbox` picks each message's `Language`:
  recipient acting or anonymous → current language, else the recipient's preferred language, else
  the current one, else English. Templates live in `Email/Templates/en|ar/{key}.html` inside the
  shared `_layout.html` (RTL for Arabic); `EmailTexts` translates priority, role and due state, and
  `key.ar` values (e.g. `actor.ar`, `name.ar` from `ArabicName`) win in Arabic.
  Notifications keep English `Title`/`Message` and add `Data` (JSON, ≤ 2000, `NotificationData`
  keys); the web app renders `notifications.types.{type}` from it and falls back to the English
  text when `Data` is null. Migration `20261208235121_AddLocalization` adds
  `Notifications.Data`, `EmailOutbox.Language` (default `en`) and `AspNetUsers.FirstNameAr/LastNameAr`.
- **Rationale**: emails are read later, away from the site, so they need the recipient's own
  language; storing values instead of finished sentences lets one notification be read in either
  language and keeps translations in the client catalogue.
- **Alternatives**: storing a title/message per language (duplicated text, more columns per new
  language); translating Problem Details on the server (clients already map field errors to
  their own messages).
