# Implementation Plan: Project Tracker MVP

**Branch**: `002-project-tracker-mvp` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-project-tracker-mvp/spec.md`

## Summary

An API-only project tracker (README §15 MVP): Admin-managed users with four roles, projects with
Project Managers, teams with Team Leaders, tasks with a fixed status workflow, history,
self-assignment, comments, time logging, in-app notifications (also pushed in real time over
SignalR since 2026-12-06), transactional email through an outbox, an audit trail, and
role-scoped dashboard data. Since 2026-12-09 it also has a two-step (emailed code) password
change, comment mentions, and English/Arabic emails and notification data (research R25–R27). Built as a single ASP.NET Core 11
Minimal API project with ASP.NET Core Identity (bearer tokens), EF Core 11 + SQLite with
migrations, hosted background services for email and reminders, and one xUnit test project
with unit tests for authorization/workflow rules and `WebApplicationFactory` integration tests
per user story.

## Technical Context

**Language/Version**: C# 14 / .NET 11 (`net11.0`), SDK 11.0.100 (research R1)

**Primary Dependencies**: ASP.NET Core Minimal APIs; ASP.NET Core Identity +
`Microsoft.AspNetCore.Identity.EntityFrameworkCore` 11.0.0 (bearer tokens, R4/R5);
`Microsoft.EntityFrameworkCore.Sqlite` 11.0.0 + `Microsoft.EntityFrameworkCore.Design`
(migrations, R7); `Microsoft.AspNetCore.OpenApi` (R17); MailKit (optional SMTP sender, R10);
ASP.NET Core SignalR (shared framework, real-time notifications, R18/R19);
built-in rate limiting, health checks, `TimeProvider`

**Storage**: SQLite file `App_Data/projecttracker.db` (WAL, foreign keys on, busy timeout),
schema via EF Core migrations applied at startup; files under `App_Data/uploads`, emails under
`App_Data/mail` in File mode

**Testing**: xUnit + `Microsoft.AspNetCore.Mvc.Testing`; temp SQLite per fixture; capturing
email sender; stepping `TimeProvider` (R16); `Microsoft.AspNetCore.SignalR.Client` 11.0.0 for
real-time notification tests

**Target Platform**: Cross-platform Kestrel service (developed on Windows 11)

**Project Type**: web-service (API only, per spec Clarification Q1)

**Performance Goals**: list pages < 1 s and dashboard views < 2 s with 50 projects / 10,000
tasks (SC-004, SC-005); setup flow ≤ 10 requests each < 1 s (SC-001)

**Constraints**: every endpoint authorized server-side (FR-008); out-of-scope → 404; Problem
Details for all errors; no secrets/tokens in logs (FR-034); email never sent inside a
transaction (R9); no required external services (constitution)

**Scale/Scope**: 15 tables + Identity tables, ~72 endpoints, 1 SignalR hub (`/hubs/notifications`),
8 user stories, 3 background jobs (outbox dispatcher, due-date reminders, password-change code
cleanup), 2 languages (en, ar)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
|-----------|------|-----------|-------------|
| I. Clean Architecture, Simply Applied (2.0.0) | Domain/Application/Infrastructure/Api projects + unit/integration/architecture test projects; services use `IAppDbContext` directly; no repository/UoW/MediatR (layout adopted 2026-12-05, superseding the single-project decision R2) | ✅ | ✅ |
| II. Contract-First REST API | `contracts/project-tracker-api.yaml` written before implementation; plural nouns, correct verbs/status codes; `/openapi/v1.json` exposed | ✅ | ✅ |
| III. Test-First | Integration tests per story written first and failing; unit tests for access rules & workflows; `dotnet test` green to finish | ✅ | ✅ |
| IV. Validation & Consistent Errors | Built-in validation + Problem Details (camelCase keys); 400/403/404/409 mapping defined (R11); no exception details leaked | ✅ | ✅ |
| V. Observability | `ILogger` for data changes and failures, trace id as correlation id, `/health` | ✅ | ✅ |
| Tech: .NET 11, Minimal APIs | `net11.0`, Minimal APIs (R1, R3) | ✅ | ✅ |
| Tech: EF Core + SQLite, schema on startup | Migrations applied at startup via `Database.Migrate()` (R7) — schema is still created on startup | ✅ | ✅ |
| Tech: xUnit + Mvc.Testing, isolated DB | Temp SQLite per fixture (R16) | ✅ | ✅ |
| Tech: No external services/paid deps | File email sender by default; SMTP optional via config; MailKit is free OSS (R10) | ✅ | ✅ |

**Result**: PASS. One item recorded in Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/002-project-tracker-mvp/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── project-tracker-api.yaml   # OpenAPI 3.1 contract
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

Clean Architecture (constitution 2.0.0, Principle I). Dependency rule:
Domain ← Application ← Infrastructure ← Api, enforced by `ProjectTracker.ArchitectureTests`.

```text
ProjectTracker.slnx
Directory.Build.props                  # net11.0, nullable, warnings as errors (all projects)
.editorconfig, .gitignore
.config/dotnet-tools.json              # dotnet-ef 11.0.0 (local tool)
src/
├── ProjectTracker.Domain/             # no dependency on other layers, ASP.NET Core or EF Core
│   ├── Entities/                      # AppUser, Project, ProjectMember, Team, TeamMember, WorkTask,
│   │                                  # TaskStatusHistory, TaskAssignmentHistory, TaskComment, TimeLog,
│   │                                  # Notification, DueReminder, EmailOutboxMessage, EmailSettings, AuditLog,
│   │                                  # PasswordChangeCode (R25)
│   ├── Enums/Enums.cs
│   ├── Specifications/                # TaskWorkflow, ProjectWorkflow, TimeLogRules (StatusGroups removed 2026-12-07, R21)
│   ├── Common/                        # Result, Error, Errors, ITimestamped, AppLanguages (R27)
│   └── ValueObjects/, Events/, Exceptions/   # reserved
├── ProjectTracker.Application/        # depends on Domain only (EF Core query APIs, no provider)
│   ├── Features/<Feature>/            # Authentication, Users, Projects, Teams, Tasks (+ comments),
│   │   ├── *Service.cs                # TimeTracking, Notifications, Dashboard, Admin
│   │   ├── DTOs/
│   │   └── Commands/, Queries/, Validators/   # reserved
│   ├── Abstractions/                  # IAppDbContext, ICurrentUser, IEmailOutbox, IEmailSender,
│   │                                  # INotificationPublisher (+ NotificationData), IPhotoStorage + PhotoRules (R20),
│   │                                  # ISignInService, IRequestLanguage (R27)
│   ├── Common/                        # Access/AccessService (all resource rules, R6), Paging, UserCacheKeys
│   ├── Behaviors/                     # reserved
│   └── DependencyInjection.cs         # AddApplication()
├── ProjectTracker.Infrastructure/     # implements every Application abstraction
│   ├── Persistence/Context/           # AppDbContext, DesignTimeDbContextFactory, UTC converters
│   ├── Persistence/Configurations/, Migrations/, Seed/ (AdminSeeder, DatabaseInitializer)
│   ├── Persistence/Repositories/      # reserved
│   ├── Identity/                      # IdentitySetup, TimedTokenProvider, SignInService
│   ├── Email/Templates/               # en/*.html, ar/*.html, _layout.html (embedded) + EmailTemplateRenderer, EmailTexts (R27)
│   ├── Email/Services/                # EmailOutbox, FileEmailSender, SmtpEmailSender
│   ├── Notifications/                 # NotificationPublisher
│   ├── Realtime/                      # NotificationHub (+ WatchTask/UnwatchTask), RealtimeInterceptor, HubCookieAuthentication (R18, R19)
│   ├── BackgroundJobs/                # OutboxDispatcher, DueDateReminderJob, PasswordChangeCodeCleanupJob (R25)
│   ├── FileStorage/                   # PhotoStorage
│   ├── Services/                      # HttpCurrentUser, HttpRequestLanguage
│   └── DependencyInjection.cs         # AddInfrastructure()
└── ProjectTracker.Api/                # composition root
    ├── Endpoints/                     # Auth (+ account pages), Users, Projects, Teams, Tasks (+ comments),
    │                                  # TimeLogs, Notifications, Dashboard, Admin
    ├── Middleware/ActiveUserMiddleware.cs
    ├── Extensions/                    # AddApi(), MapTrackerEndpoints() (+ MapHub<NotificationHub>), ProblemMapping
    ├── Configuration/Policies.cs
    ├── Filters/                       # reserved
    ├── wwwroot/, appsettings*.json    # incl. Realtime:AccessTokenCookie / Realtime:AllowedOrigins (R19)
    └── Program.cs
tests/
├── ProjectTracker.UnitTests/          # Domain/ (workflow rules), Application/ (AccessService)
├── ProjectTracker.IntegrationTests/   # Common/ (TrackerFactory, TestUsers, TrackerApi), Authentication/,
│                                      # Users/, Projects/, Tasks/, Notifications/, Dashboard/, Infrastructure/
└── ProjectTracker.ArchitectureTests/  # layer dependency rules
```

**Structure Decision**: The repository's only product, with its own solution file
(`ProjectTracker.slnx`), split into Domain, Application, Infrastructure and Api projects plus
unit, integration and architecture test projects. Endpoints stay thin and call feature
services; all authorization rules live in `AccessService`; all workflow rules live in
`Domain/Specifications`. Feature services use `IAppDbContext` directly (no repositories) and
no MediatR/CQRS library is used; the reserved folders stay empty until a spec needs them.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | The four-project layout is now the constitution's baseline (2.0.0); no repositories, MediatR or pipeline behaviors were added | — |
