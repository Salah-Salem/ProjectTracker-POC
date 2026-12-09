# ProjectTracker-POC: Project Guide

This guide explains what the product does, what every folder and file does, how a request moves
through the system, and the steps to follow when you add a new feature. Read sections 1 to 4
first: they give you the picture you need to understand everything else. Sections 5 and 6 are a
file-by-file reference to look things up in. Section 7 is the checklist for adding features.

*Last updated 2026-12-09 (two-step password change, comment mentions, English/Arabic emails and
notifications, Arabic names, task dates not in the past).*

**Contents**

1. [The big picture](#1-the-big-picture)
2. [Running the project](#2-running-the-project)
3. [How one request flows end to end](#3-how-one-request-flows-end-to-end)
4. [Core concepts and conventions](#4-core-concepts-and-conventions)
5. [Backend file-by-file reference](#5-backend-file-by-file-reference-poc-backend)
6. [Frontend file-by-file reference](#6-frontend-file-by-file-reference-poc-frontend)
7. [How to add a new feature](#7-how-to-add-a-new-feature)
8. [Gotchas and known doc mismatches](#8-gotchas-and-known-doc-mismatches)

---

## 1. The big picture

A project tracker (in the spirit of Trello or Jira) with projects, teams, tasks, comments, time
logs, notifications and dashboards. There are two applications in one repository:

| Folder | What it is | Stack |
|---|---|---|
| `POC-backend/` | REST API (the "service") | ASP.NET Core 11 minimal APIs, EF Core 11 + SQLite, ASP.NET Core Identity, SignalR |
| `POC-frontend/` | Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind, TanStack Query, Zustand, next-intl |

```text
 Browser
   │  fetch('/bff/api/...')  + header X-PT-Client: web      (no tokens in the browser)
   ▼
 Next.js web app  :3000
   ├─ src/proxy.ts            optimistic "is signed in?" redirect gate for pages
   ├─ app/(public|app)/...    pages → features/* components
   └─ app/bff/*               Backend-for-Frontend: holds tokens in HttpOnly cookies,
   │                          forwards /bff/api/* → API with "Authorization: Bearer ..."
   ▼
 ASP.NET Core API  :5112
   ├─ Api              endpoints (HTTP only), middleware, auth policies
   ├─ Application      services = business use cases + permission checks
   ├─ Domain           entities, enums, workflow rules (pure C#)
   └─ Infrastructure   EF Core/SQLite, Identity, email outbox, background jobs, SignalR hub, files
   ▼
 SQLite  (src/ProjectTracker.Api/App_Data/projecttracker.db)

 Live updates: browser ⇄ WebSocket /bff/hubs/notifications ⇄ (Next rewrite) ⇄ API /hubs/notifications
```

**Roles:** Admin, Project Manager (PM), Team Leader, Member. Every endpoint also checks the
caller's rights on the specific resource (project, team, task), not only their system role.

### 1.1 What the product does (feature map)

| Feature | What users can do | Backend (service) | Frontend (feature folder) |
|---|---|---|---|
| Accounts | Sign in/out, register + activate, accept invitation, forgot/reset password, lockout after 5 failures | `AuthService*` | `features/auth` |
| Profile | Names (+ optional Arabic name), job title, phone, language, email opt-outs, photo, email change, **two-step password change** (emailed 6-digit code) | `ProfileService`, `AuthService.Password` | `features/profile` |
| Users (Admin) | Invite, edit role, deactivate/reactivate, delete unused invitations | `UserService` | `features/users` |
| Projects | Create (Admin), edit, status workflow, archive, members | `ProjectService`, `MembershipService` | `features/projects` |
| Teams | Create/edit/archive, leader, members (one team per project per user) | `TeamService` | `features/teams` |
| Tasks | Create/edit (dates not in the past), assign, 5-status workflow, history, self-assign, archive | `TaskService*` | `features/tasks`, `features/my-work` |
| Comments | Add/edit/delete (15-min window), **@mentions**, live updates for viewers | `CommentService`, `CommentMentions` | `features/tasks/Comments`, `MentionTextarea` |
| Time | Log time, edit/delete within 7 days, summaries | `TimeLogService` | `features/time` |
| Notifications | Bell with unread count, real-time push, shown in the reader's language | `NotificationService`, `NotificationPublisher`, `NotificationHub` | `features/notifications` |
| Email | Outbox with retries, English or Arabic per recipient | `EmailOutbox`, `OutboxDispatcher` | — |
| Dashboard | Role-scoped cards and charts with filters | `DashboardService` | `features/dashboard` |
| Admin | Email category switches, audit log | `EmailSettingsService`, `AuditService` | (API only) |
| Languages | Whole UI in English or Arabic (RTL); service remembers each user's language for emails | `AppLanguages`, `IRequestLanguage` | `messages/*.json`, `i18n/` |

---

## 2. Running the project

**Prerequisites:** .NET SDK 11.0.100+, Node.js 22+.

```bash
# API
cd POC-backend
dotnet tool restore                                    # installs dotnet-ef
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminEmail" "admin@example.test"
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminPassword" "<strong password>"
dotnet run --project src/ProjectTracker.Api            # http://localhost:5112

# Web app
cd POC-frontend
cp .env.example .env.local                             # PT_API_BASE_URL=http://localhost:5112
npm install
npm run dev                                            # http://localhost:3000
```

- On first start the database is created from the migrations and the Admin is seeded.
- In Development: Swagger at `/swagger`, OpenAPI at `/openapi/v1.json`, health at `/health`.
- Emails are not sent in Development. They are written as `.eml` files to
  `src/ProjectTracker.Api/App_Data/mail/`. Open them to follow activation and reset links.

**Tests**

| Where | Command | What runs |
|---|---|---|
| Backend | `dotnet test ProjectTracker.slnx` | Unit, integration (real HTTP + temp SQLite) and architecture tests |
| Backend | `dotnet test --filter Category!=Performance` | Same, skipping the slow performance suite |
| Frontend | `npm test` | Vitest unit + flow tests against an in-memory fake API (MSW); no backend needed |
| Frontend | `npm run e2e` | Playwright against a running app and API |
| Frontend | `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

> If the API is running, `dotnet build`/`dotnet test` can fail with "file is locked by
> ProjectTracker.Api". Stop the API, or build to another folder with
> `--artifacts-path <some temp dir>`.

---

## 3. How one request flows end to end

Example: a user posts a comment on task 42 from the task page.

### 3.1 In the browser (frontend)

1. **Page:** `app/(app)/tasks/[taskId]/page.tsx` is only a thin wrapper. It parses the id
   (`lib/route-id.ts`) and renders `features/tasks/TaskPage.tsx` → `TaskDetail.tsx` → `Comments.tsx`.
2. **Form:** `Comments.tsx` uses `react-hook-form` with the zod schema `commentSchema`
   (`features/tasks/schemas.ts`). Validation messages are i18n *keys* such as `validation.required`.
   The box is a `MentionTextarea`: typing `@` suggests project members, and on submit
   `toStoredContent` (`lib/mentions.ts`) turns each picked `@Ann Lee` into `@[Ann Lee](<userId>)`.
3. **Hook:** on submit it calls `useAddComment(taskId)` from `features/tasks/hooks.ts`:
   ```ts
   useMutation({
     mutationFn: (content) => unwrap(api.POST('/api/tasks/{taskId}/comments', { params: { path: { taskId } }, body: { content } })),
     onSuccess: () => invalidate.comments(qc, taskId),
   });
   ```
4. **Typed client:** `lib/api/client.ts` (`openapi-fetch`) sends `POST /bff/api/tasks/42/comments`
   with the header `X-PT-Client: web`. Paths, params and bodies are type-checked against
   `lib/api/schema.d.ts`, which is generated from the backend OpenAPI contract.

### 3.2 In the Next.js server (BFF)

5. `app/bff/api/[...path]/route.ts` receives the request and:
   - checks the CSRF guard (`lib/bff/guards.ts`: the client header, plus a same-origin `Origin` on writes);
   - builds a safe upstream URL (`lib/bff/upstream.ts`: blocks path traversal) →
     `http://localhost:5112/api/tasks/42/comments`;
   - sets `Accept-Language` to the site's language (`siteLanguage()`: `pt_locale` cookie first), so the
     API knows which language the user reads;
   - calls `withSession` (`lib/bff/session.ts`), which adds `Authorization: Bearer <pt_at cookie>`.
     On a 401 it refreshes the tokens once with `pt_rt` and retries. If that fails, it answers 401
     with `X-Session-Ended: 1` and clears the cookies;
   - copies back only the status, content type, `Location` and body, and sets fresh cookies if the tokens were refreshed.

### 3.3 In the API (backend)

6. **Pipeline** (`Program.cs`): exception handler → CORS → authentication (Identity bearer
   token) → `ActiveUserMiddleware` (rejects deactivated users, refreshes the role from the DB) →
   authorization (every endpoint requires a signed-in user unless marked anonymous) → rate limiter.
7. **Endpoint** (`Api/Endpoints/Tasks/CommentEndpoints.cs`): does no logic. It binds the route
   and body, calls the service, and turns the `Result` into HTTP:
   ```csharp
   app.MapPost("/api/tasks/{taskId:int}/comments", async (int taskId, CommentRequest request, CommentService comments, CancellationToken ct) =>
       (await comments.CreateAsync(taskId, request, ct)).ToHttp(c => TypedResults.Created($"/api/comments/{c.Id}", c)));
   ```
   Data annotations on `CommentRequest` (`[Required]`, `[StringLength]`) are validated
   automatically, and failures return 400.
8. **Service** (`Application/Features/Tasks/CommentService.cs`) holds the business logic:
   - loads the task and asks `AccessService.GetProjectContextAsync` for the caller's rights;
   - not allowed to see it → `Errors.NotFound("Task")` (404, so the API never reveals that it exists);
   - archived → `Errors.Conflict(...)` (409);
   - creates the `TaskComment`; reads mentioned user ids with `CommentMentions.UserIds(...)`, keeps only
     those who can see the task, and notifies them with `TaskMentioned`;
   - calls `INotificationPublisher.Notify(...)` with `TaskCommented` for the assignee, reporter and team
     leaders (minus anyone already mentioned), passing a `data` map (task key, actor, snippet…) so the
     web app can show the notification in Arabic or English;
   - `SaveChangesAsync`, then returns the `CommentResponse` DTO.
9. **Persistence** (`Infrastructure/Persistence/Context/AppDbContext.cs`): sets
   `CreatedAt`/`UpdatedAt`, stores dates as UTC, and bumps `Version` for concurrency.
10. **Realtime** (`Infrastructure/Realtime/RealtimeInterceptor.cs`): after the commit succeeds, it pushes
    `NotificationReceived` to each recipient and `CommentsChanged(42)` to everyone watching task 42
    over SignalR.
11. **Response:** `201 Created` + JSON. Errors are returned as RFC 9457 Problem Details
    (`Api/Extensions/ProblemMapping.cs`).

### 3.4 Back in the browser

12. `unwrap` returns the data, or throws an `ApiError` with a `kind` (`Validation`, `Forbidden`,
    `NotFound`, `Conflict`, `SessionEnded`, …) chosen by `classify()`.
13. `onSuccess` → `invalidate.comments(...)` (`lib/api/invalidate.ts`) marks the cached query keys
    (`lib/api/query-keys.ts`) as stale → React Query refetches → the list re-renders.
14. Other users with the same task open receive `CommentsChanged` via
    `features/notifications/connection.ts` → their comment query refetches.
15. A `SessionEnded` error anywhere is caught once, globally, in `app/providers.tsx`, which
    redirects to `/sign-in?reason=session-ended`.

---

## 4. Core concepts and conventions

### 4.1 Backend: Clean Architecture layers

```text
Domain  ◄── Application  ◄── Infrastructure  ◄── Api
(pure)      (use cases)      (technical)         (HTTP, composition root)
```

| Layer | Put here | Never put here |
|---|---|---|
| **Domain** | Entities, enums, workflow rules (`Specifications/`), `Result`/`Errors` | ASP.NET, EF Core, SQLite |
| **Application** | Services (one per feature), DTOs, `AccessService` permission rules, interfaces for anything technical (`Abstractions/`) | ASP.NET, SQLite, MailKit, references to Infrastructure or Api |
| **Infrastructure** | `AppDbContext`, EF configurations, migrations, Identity, email, background jobs, SignalR, file storage: implementations of the `Abstractions/` interfaces | References to Api |
| **Api** | Endpoints (thin), middleware, auth policies, Problem Details mapping, `Program.cs` | Business logic, `*Service` classes |

These rules are **enforced** by `tests/ProjectTracker.ArchitectureTests/LayerDependencyTests.cs`.
It also checks that every interface in `Application/Abstractions` has an implementation in
Infrastructure, and that `*Endpoints` classes exist only in `Api/Endpoints`.

**No CQRS, no repositories.** The `Commands/`, `Queries/`, `Validators/`, `Behaviors/`,
`Repositories/`, `Events/`, `Exceptions/`, `ValueObjects/` and `Filters/` folders only hold
`.gitkeep` placeholders. The real pattern is *a service class per feature that uses
`IAppDbContext` directly*. Large services are split into `partial` files such as
`TaskService.cs`, `TaskService.Workflow.cs` and `TaskService.SelfAssign.cs`.

### 4.2 Errors: `Result` instead of exceptions

Services return `Result<T>` or `Result` (`Domain/Common/Result.cs`), never throw for business
failures. Endpoints call `.ToHttp()`:

| `Errors.` factory | HTTP |
|---|---|
| `Validation(field, msg)` | 400 with camelCase field keys |
| `Unauthorized()` | 401 |
| `Forbidden(detail)` | 403: you can see the resource but may not do this action |
| `NotFound(what)` | 404: it does not exist **or you are not allowed to see it** |
| `Conflict(detail)` / `StaleVersion()` | 409: rule conflict, or someone else changed the record |

Success: `ToHttp()` = 200, `Result` without a value = 204, or pass a lambda for 201/202.

### 4.3 Permissions

- **Backend (the real check):** `Application/Common/Access/AccessService*.cs`.
  `GetProjectContextAsync(projectId)` returns a `ProjectContext` with `CanSee` (Admin, PM or
  active member), `CanManage` (Admin or PM) and `IsTeamLeaderOf(teamId)`. Static helpers decide
  `CanCreateTask`, `CanEditTask`, `CanAssign`, `CanChangeStatus` and so on. The system role
  *caps* what membership grants: a Member who is set as a project's PM still gets no PM rights.
- **Frontend (only hides buttons):** `POC-frontend/src/lib/permissions.ts` mirrors those rules
  so the UI does not offer actions that would fail. Whenever you change a backend rule, update
  both.

### 4.4 Data conventions

- **Optimistic concurrency:** `Project`, `Team` and `WorkTask` have an int `Version`. Update
  requests must send the current `version`; a stale value returns 409, and the UI shows `ConflictBanner`.
- **Soft deletes/flags:** comments (`IsDeleted`), time logs (`IsDeleted`), memberships
  (`IsActive`), archived projects/teams/tasks (`IsArchived`, read-only). Foreign keys **never
  cascade** (`DeleteBehavior.Restrict`).
- **Dates:** instants are UTC `DateTime`; calendar dates are `DateOnly`. The frontend also works in UTC.
- **Enum numbers are pinned:** `WorkTaskStatus` values 3, 4 and 7 were removed and must never be reused.
  New enum values are **appended** (e.g. `EmailCategory.PasswordChangeCode` is last) so stored numbers never move.
- **Task dates:** a start or due date set on create, or changed on edit, must be today (UTC) or later;
  an unchanged past date is kept. Same rule in `TaskService.ValidateFieldsAsync` and `taskSchemaFor()`.
- **Audit:** sensitive admin actions call `AuditService.Record(...)` in the same save.
- **Notifications / email:** call `INotificationPublisher.Notify(...)` and
  `IEmailOutbox.EnqueueAsync(...)` *before* `SaveChangesAsync`. They are written in the same
  transaction. The outbox job sends the emails later, with retries.

### 4.5 Authentication

- ASP.NET Core Identity issues **opaque bearer tokens**, not JWTs (some docs say JWT): an access
  token for 15 minutes and a refresh token for 7 days. Lockout after 5 failures.
- The web app never exposes tokens to JavaScript. The BFF keeps them in HttpOnly cookies
  `pt_at` (access) and `pt_rt` (refresh).
- The SignalR hub accepts the `pt_at` cookie (origin-checked) because the WebSocket comes
  through the Next.js rewrite (`Infrastructure/Realtime/HubCookieAuthentication.cs`).
- Emailed links (activate, invite, reset, change email) use custom time-limited, single-use
  token providers (`Infrastructure/Identity/TimedTokenProvider.cs`).
- **Changing a password takes two steps:** `POST /api/auth/change-password/code` checks the current
  password and emails a 6-digit code (stored only as a hash in `PasswordChangeCode`, valid 5 minutes,
  single use, 5 wrong tries max); `POST /api/auth/change-password` sends current password + new
  password + code. The change rotates the security stamp (other sessions end); the web app signs in
  again so this device stays signed in. `PasswordChangeCodeCleanupJob` deletes old codes every minute.

### 4.6 Languages (English and Arabic) end to end

- **UI:** next-intl without URL prefixes. The language comes from the `pt_locale` cookie, else the
  browser, else English. Arabic switches the whole layout to right-to-left.
- **Telling the API:** the BFF sends `Accept-Language` = site language on every call and at sign-in.
  The API reads it through `IRequestLanguage` and saves it on the user (`AppUser.PreferredLanguage`)
  at registration and sign-in. Switching language while signed in also calls `PUT /api/users/me/language`.
- **Emails:** `EmailOutbox` picks each email's language: the site's language when the recipient is the
  one acting (or nobody is signed in, e.g. forgot-password), otherwise the recipient's saved language.
  Templates are `Infrastructure/Email/Templates/en/*.html` and `ar/*.html` inside `_layout.html`.
  Data values may have an Arabic variant `key.ar` (e.g. `name.ar` from the user's Arabic name).
- **Notifications:** stored with an English `Title`/`Message` **and** a `Data` JSON map
  (`NotificationData` keys). The web app builds the sentence in the current language from
  `notifications.types.<Type>` in `messages/*.json` (`features/notifications/text.ts`).
- **Error messages** from the API stay English; the web app maps them to translated messages.

### 4.7 Frontend conventions

- **Imports** are rooted at `src/` (`import ... from 'lib/api/client'`), set by `tsconfig.json` `paths`.
- **Pages are thin.** `src/app/**/page.tsx` only renders a component from `src/features/<area>/`.
- **Each feature folder** has `hooks.ts` (React Query), `schemas.ts` (zod), components, and
  optionally `url-filters.ts`.
- **Server state** lives only in React Query. **UI state** (theme, sidebar, toasts, session) lives in Zustand (`src/stores`).
- **Filters, tabs and paging** are kept in the URL (`lib/url-state.ts`), so they are bookmarkable.
- **All text** comes from `messages/en.json` + `messages/ar.json`. The keys must match exactly; a unit test enforces this.
- **RTL:** use logical Tailwind classes (`ms-`, `pe-`, `text-start`). ESLint *rejects* `ml-`, `pr-`, `text-left`, etc.
- **This is Next.js 16:** `src/proxy.ts` replaces `middleware.ts`. Check
  `node_modules/next/dist/docs/` before using a Next API you remember from older versions.

---

## 5. Backend file-by-file reference (`POC-backend/`)

### 5.1 Root

- `ProjectTracker.slnx`: Solution file listing the 4 `src` projects and 3 test projects.
- `Directory.Build.props`: Shared settings: `net11.0`, nullable on, implicit usings, **warnings are errors**.
- `.editorconfig`: Code style (file-scoped namespaces matching folders, `var`, primary constructors, `I` prefix for interfaces).
- `.gitignore`: Ignores `bin/`, `obj/`, `App_Data/`, `*.db`.
- `.config/dotnet-tools.json`: Pins `dotnet-ef` 11.0.0 (for migrations).
- `README.md`: The full **product requirements and technical spec** (roles, permission matrix, workflows, DB design, MVP scope). This is not a run guide.
- `docs/project-tracker.md`: The backend run guide: secrets, email settings, behaviour notes (404 vs 403, `version`, UTC), migrations.
- `specs/002-project-tracker-mvp/`: Spec Kit docs for the API: `spec.md`, `plan.md`, `research.md` (decisions that code comments cite), `data-model.md`, `tasks.md`, `quickstart.md`, and **`contracts/project-tracker-api.yaml`, the OpenAPI contract**. The frontend types are generated from this file, and a test checks that every path in it is served. `research.md` decisions now run R1–R27 (R23–R27: task dates, user summaries, two-step password change, mentions, localization).
- `specs/003-web-ui-core/`: Spec Kit docs for the web UI, including `contracts/bff.md` (BFF rules) and `contracts/ui-routes.md`.
- `.specify/`: GitHub Spec Kit tooling (templates, PowerShell scripts, `memory/constitution.md` with the project principles: Clean Architecture, contract-first, test-first, consistent errors). Used by the `/speckit-*` skills in `.claude/skills/`.

### 5.2 `src/ProjectTracker.Domain`: entities and rules (pure C#)

- `ProjectTracker.Domain.csproj`: No project references; only `Identity.Stores` (for `IdentityUser`).
- `GlobalUsings.cs`: Global usings for the Domain namespaces.
- `Common/ITimestamped.cs`: Marks entities whose `CreatedAt`/`UpdatedAt` are set automatically.
- `Common/AppLanguages.cs`: The supported languages (`en`, `ar`), `Normalize("ar-EG") → "ar"`, and `FromAcceptLanguage(header)`.
- `Common/Result.cs`: `ErrorKind`, `Error`, the `Errors` factory, and `Result<T>`/`Result` (see §4.2).
- `Entities/AppUser.cs`: The user (extends `IdentityUser`): names, optional Arabic names (`FirstNameAr`, `LastNameAr`, computed `ArabicName`), job title, `PreferredLanguage` (`en`/`ar`, used for emails), photo, `Role`, `IsActive`, `PendingEmail`, email opt-outs (`NotificationPreferences`).
- `Entities/PasswordChangeCode.cs`: The hashed 6-digit code for a password change (`Lifespan` 5 min, `MaxAttempts` 5, `UsedAt`).
- `Entities/Project.cs`: `Project` (Key, Name, Status, PM, `NextTaskNumber`, `IsArchived`, `Version`) and `ProjectMember` (soft `IsActive`).
- `Entities/Team.cs`: `Team` (per project, optional `TeamLeaderId`, `Version`) and `TeamMember`.
- `Entities/WorkTask.cs`: `WorkTask` (key `WEB-1`, status, priority, assignee, reporter, dates, estimate, labels, `AllowSelfAssignment`, `Version`), plus `TaskStatusHistory` and `TaskAssignmentHistory`.
- `Entities/TaskComment.cs`: A comment (max 5000 chars), soft delete, `EditWindow` = 15 min.
- `Entities/TimeLog.cs`: Time entry (1–1440 min per entry), soft delete.
- `Entities/DueReminder.cs`: Key (TaskId, Date); guarantees at most one due reminder per task per day.
- `Entities/SystemEntities.cs`: `Notification` (in-app; English `Title`/`Message` + `Data` JSON for translation), `EmailOutboxMessage` (queued email with its `Language`), `EmailSettings` (single row), `AuditLog`.
- `Enums/Enums.cs`: All enums: `SystemRole`, `ProjectStatus`, `WorkTaskStatus` (pinned numbers), `Priority`, `NotificationType` (incl. `TaskMentioned`), `EmailCategory` (incl. `PasswordChangeCode`), … and which email categories are essential.
- `Specifications/TaskWorkflow.cs`: Allowed task status moves (New→ToDo/Active, ToDo→Active, Active→ToDo/Resolved, Resolved→Closed/Active, Closed→Active); Admin/PM override to Closed; open statuses; sets `ResolvedAt`.
- `Specifications/ProjectWorkflow.cs`: Allowed project status moves; Active needs a PM; close is blocked while tasks are open (Admin override); reopen is Admin-only.
- `Specifications/TimeLogRules.cs`: Duration range, no future dates, 7-day correction window (Admin is exempt).

### 5.3 `src/ProjectTracker.Application`: use cases

- `ProjectTracker.Application.csproj`: References Domain, EF Core (not SQLite) and Identity.Core.
- `GlobalUsings.cs`: Global usings for every feature namespace.
- `DependencyInjection.cs`: `AddApplication()` registers every service as scoped. **Register new services here.**

**Abstractions/** are interfaces that Infrastructure implements:
- `CurrentUser/ICurrentUser.cs`: The caller (`Id`, `Role`, `IsAdmin`).
- `CurrentUser/IRequestLanguage.cs`: The site language of the current request (from `Accept-Language`) and the caller id; null in background jobs.
- `Persistence/IAppDbContext.cs`: All `DbSet`s, `UtcNow`, `SaveChangesAsync`, `TrySaveAsync` (turns concurrency or unique-constraint failures into 409). **Add a `DbSet` here for a new entity.**
- `Persistence/DbContextExtensions.cs`: `ExpectVersion(entity, version)` for the optimistic-concurrency check.
- `Notifications/INotificationPublisher.cs`: `Notify(recipients, actorId, type, title, message, entityType, id, data)`; never notifies the actor. `NotificationData` holds the `data` keys (`taskKey`, `actor`, `from`/`to`, …) and helpers `ForTask`/`ForProject`.
- `Email/IEmailOutbox.cs`, `Email/IEmailSender.cs`, `Email/EmailTemplateKeys.cs`: Queue emails by template key; build front-end links with `AppLink(route)`. `LocalizedValues.WithName(...)` adds a name and its Arabic variant (`key.ar`).
- `FileStorage/IPhotoStorage.cs`, `FileStorage/PhotoRules.cs`: Profile photo storage and rules (png/jpg/jpeg/webp, 2 MB).
- `Identity/ISignInService.cs`, `Identity/TokenProviders.cs`: Password sign-in and refresh; lifetimes of emailed links (reset 60 min, invitation 72 h, email change 24 h).

**Common/**
- `Access/AccessService.cs`: `ProjectContext` and the project visibility rules (see §4.3).
- `Access/AccessService.Tasks.cs`: Task rules: create, edit, assign, change status, override.
- `Access/AccessService.Teams.cs`: Teams the caller leads; who can manage team members.
- `Paging.cs`: `PagedResult<T>`, `IPaged`, `ToPageAsync()` (default page size 20, max 100).
- `UserCacheKeys.cs`: Cache key for the 30-second "is active / role" lookup.

**Features/** has one folder per area. Each has a service (sometimes split into partials) and `DTOs/`:
- `Authentication/AuthService*.cs`: Login (same generic 401 for every failure; remembers the site language), refresh, logout (rotates the security stamp), register + activate, accept invitation, forgot/reset password, **two-step change password** (`RequestPasswordChangeCodeAsync` then `ChangePasswordAsync`, in `AuthService.Password.cs`), confirm email. `DTOs/AuthDtos.cs` holds the requests; register rejects unknown fields such as `role`.
- `Users/UserService.cs`: Admin user management (invite, edit, activate/deactivate, resend invite; protects the last Admin), list assignable users, view a user (visible only if you share a project).
- `Users/UserService.Delete.cs`: Hard delete only for never-activated, unreferenced users.
- `Users/ProfileService.cs`: Your own profile (incl. Arabic names and language), `SetLanguageAsync` (remember the site language), email preferences, email change, photo.
- `Users/DTOs/*`: `UserResponse`, `UserSummary` (id, display name, email, first/last name, `hasPhoto`; used inside every other resource), admin and profile requests (`UpdateProfileRequest`, `LanguageRequest`, `ChangeEmailRequest`).
- `Projects/ProjectService.cs` (+ `.Stats.cs`): Create (Admin), list visible, get with stats, update (`version`), change status (workflow), archive.
- `Projects/MembershipService.cs` (+ `.Tasks.cs`): Add, remove and leave project membership; removing someone with open tasks returns 409 listing them unless `openTasks=unassign`.
- `Projects/DTOs/ProjectDtos.cs`: Project requests and responses.
- `Teams/TeamService.cs` (+ `.Workload.cs`): Team CRUD, members (one team per project per user), per-member workload.
- `Teams/DTOs/TeamDtos.cs`: Team requests and responses.
- `Tasks/TaskService.cs`: Create (allocates the next `KEY-n`), get, update, archive, list (filters, sort, paging), my tasks, history.
- `Tasks/TaskService.Workflow.cs`: Change status (with history and notifications), assign/reassign (with email).
- `Tasks/TaskService.SelfAssign.cs`: "Take task" with a single conditional UPDATE so only one concurrent caller wins; list available tasks.
- `Tasks/TaskService.Time.cs`: Logged-minutes totals per task.
- `Tasks/CommentService.cs`: List, create (notifies watchers and mentioned people), edit (author within 15 min; notifies only newly mentioned people), delete (soft; author within 15 min, or Admin/PM moderation, which is audited).
- `Tasks/CommentMentions.cs`: Reads `@[Name](userId)` mentions from comment text (`UserIds`) and turns them into `@Name` for notification text (`ToPlainText`).
- `Tasks/DTOs/TaskDtos.cs`, `Tasks/DTOs/CommentDtos.cs`: Task and comment requests and responses (`CommentResponse.CanEdit`).
- `TimeTracking/TimeLogService.cs`: Log, list, edit and delete time (owner within 7 days, or Admin); project time summary.
- `TimeTracking/DTOs/TimeLogDtos.cs`: Time log requests and responses.
- `Notifications/NotificationService.cs`: Your inbox: list, unread count, mark read, mark all read.
- `Notifications/DTOs/NotificationDtos.cs`: Includes `actionRoute` (e.g. `/tasks/42`) for the UI link.
- `Dashboard/DashboardService.cs`: Summary and charts, scoped by role (System / Projects / Team / Personal), filtered by date, project, team, assignee, status and priority.
- `Dashboard/DTOs/DashboardDtos.cs`: `ChartData`, `ChartSeries`, summary cards.
- `Admin/AuditService.cs` (+ `.Query.cs`): Write audit rows (secrets stripped) and query them.
- `Admin/EmailSettingsService.cs`: Globally disable non-essential email categories.
- `Admin/DTOs/AdminDtos.cs`: Admin requests and responses.

### 5.4 `src/ProjectTracker.Infrastructure`: technical implementations

- `ProjectTracker.Infrastructure.csproj`: References Application, SQLite, Identity EF, MailKit; embeds the email templates.
- `GlobalUsings.cs`: Global usings.
- `DependencyInjection.cs`: `AddInfrastructure()`: DbContext (SQLite + `RealtimeInterceptor`), Identity, `ICurrentUser`, notifications, SignalR, photo storage, email sender (File or SMTP), outbox and background jobs.

**Persistence/**
- `Context/AppDbContext.cs`: The EF context (an Identity context too). Applies all configurations, UTC converters, `Version` concurrency tokens, no cascade deletes, automatic timestamps. **Add a `DbSet` for a new entity here.**
- `Context/DesignTimeDbContextFactory.cs`: Lets `dotnet ef` build the context without starting the app.
- `Context/UtcDateTimeConverter.cs`: Stores and reads `DateTime` as UTC.
- `Configurations/*.cs`: Fluent EF mapping per area (keys, indexes, lengths, FKs, JSON columns): `SystemConfigurations`, `ProjectConfigurations`, `TeamConfigurations`, `TaskConfigurations`, `CommentConfigurations`, `TimeLogConfiguration`, `DueReminderConfiguration`, `PasswordChangeCodeConfiguration`. **Add one for each new entity.**
- `Migrations/`: 12 EF migrations (latest: `AddPasswordChangeCodes`, `AddLocalization`) plus the model snapshot. Generated; do not edit by hand.
- `Seed/DatabaseInitializer.cs`: Runs at startup: migrate, enable WAL, seed.
- `Seed/AdminSeeder.cs`: Creates the 4 roles and the first Admin from `Seed:*` secrets.

**Identity/**
- `IdentitySetup.cs`: Identity configuration: bearer tokens, password rules, lockout, custom token providers.
- `SignInService.cs`: Password sign-in and refresh-token validation.
- `TimedTokenProvider.cs`: Time-limited, single-use tokens for emailed links.

**Realtime/**
- `NotificationHub.cs`: SignalR hub at `/hubs/notifications`. Pushes `NotificationReceived` and `CommentsChanged`. `WatchTask`/`UnwatchTask` join and leave a task's group (with a permission check).
- `RealtimeInterceptor.cs`: EF save interceptor. After a successful commit it pushes new notifications and "comments changed" events.
- `HubCookieAuthentication.cs`: Lets the hub authenticate with the `pt_at` cookie from allowed origins.

**Email/**
- `EmailOptions.cs`: `Email:*` settings (File or SMTP mode, base URL for links).
- `Services/EmailOutbox.cs`: Writes outbox rows, respecting global and user opt-outs, and picks each email's language (see §4.6).
- `Services/EmailSenders.cs`: `FileEmailSender` (`.eml` files) and `SmtpEmailSender` (MailKit).
- `Templates/EmailTemplateRenderer.cs`: Renders `{language}/{key}.html` inside `_layout.html` with `{{placeholders}}` (HTML-encoded; `key.ar` values win in Arabic). Subject, preheader and button label come from HTML comments at the top.
- `Templates/EmailTexts.cs`: Translations of values used in emails (priority, role, due state) and date formatting.
- `Templates/_layout.html`: The shared branded frame (right-to-left for Arabic).
- `Templates/en/*.html`, `Templates/ar/*.html`: activation, invitation, password-reset, password-change-code, email-change, task-assignment, task-reassignment, due-date-reminder, project-membership. **Every template exists in both languages.**

**Other**
- `BackgroundJobs/OutboxDispatcher.cs`: Every 10 s sends queued emails, retrying with backoff up to 5 times.
- `BackgroundJobs/DueDateReminderJob.cs`: Hourly; sends due-soon and overdue notifications and emails, once per task per day.
- `BackgroundJobs/PasswordChangeCodeCleanupJob.cs`: Every minute; deletes expired, used or locked password-change codes.
- `Notifications/NotificationPublisher.cs`: Adds `Notification` rows (deduplicated, never to the actor) and serializes `data` (shortening long values to fit 2000 chars).
- `FileStorage/PhotoStorage.cs`: Saves profile photos and checks that the file's real content type matches its extension.
- `Services/HttpCurrentUser.cs`: `ICurrentUser` read from the HTTP request's claims.
- `Services/HttpRequestLanguage.cs`: `IRequestLanguage` read from the request's `Accept-Language` header.

### 5.5 `src/ProjectTracker.Api`: HTTP layer

- `Program.cs`: Startup: DI → database init → middleware pipeline → `MapTrackerEndpoints()`.
- `ProjectTracker.Api.csproj`: Web project; user-secrets id; OpenAPI and Swagger UI.
- `GlobalUsings.cs`: Global usings.
- `appsettings.json` / `appsettings.Development.json`: Connection string, token lifetimes, email, seed, CORS, realtime origins, background jobs. Development points email links at `http://localhost:3000`.
- `Properties/launchSettings.json`: Run profiles (http `5112`, https `7178`).
- `Configuration/Policies.cs`: The `AdminOnly` policy name.
- `Middleware/ActiveUserMiddleware.cs`: On every authenticated request: 401 if the user was deactivated; replaces the token's role with the current DB role (30 s cache).
- `Extensions/ServiceCollectionExtensions.cs`: `AddApi()`: authentication required by default, `AdminOnly` policy, rate limiter for auth endpoints, string enums in JSON, validation, Problem Details, OpenAPI, CORS.
- `Extensions/EndpointRouteBuilderExtensions.cs`: `MapTrackerEndpoints()` maps every feature and the hub. **Register new endpoint groups here.**
- `Extensions/ProblemMapping.cs`: `Result` → HTTP (see §4.2).
- `Endpoints/Auth/*`: `/api/auth/*`: login, refresh, logout, me, register, activate, accept invitation, forgot/reset password, `change-password/code` + `change-password` (`AuthEndpoints.Password.cs`), confirm email. `PageEndpoints.cs` serves the fallback HTML pages.
- `Endpoints/Users/*`: `/api/users` (admin management, assignable, get) and `/api/users/me/*` in `UserEndpoints.Profile.cs` (profile, language, email, photo). The profile is split by behaviour, not by screen section: all plain fields share `PUT /me/profile`; email change, password change and photo have their own endpoints because they have different security rules, side effects or content types.
- `Endpoints/Projects/*`: `/api/projects` CRUD, status, archive, members.
- `Endpoints/Teams/TeamEndpoints.cs`: Project teams and `/api/teams/{id}` (members, archive).
- `Endpoints/Tasks/TaskEndpoints.cs`: Project tasks and `/api/tasks/*` (mine, get, update, status, assignee, archive, history).
- `Endpoints/Tasks/TaskEndpoints.Collaboration.cs`: Available tasks and self-assign.
- `Endpoints/Tasks/CommentEndpoints.cs`: Task comments; edit and delete a comment.
- `Endpoints/TimeLogs/TimeLogEndpoints.cs`: Task time logs, project time summary, my time logs, edit and delete.
- `Endpoints/Notifications/NotificationEndpoints.cs`: Inbox, unread count, mark read.
- `Endpoints/Dashboard/DashboardEndpoints.cs`: Summary and chart endpoints.
- `Endpoints/Admin/AdminEndpoints.cs`: Email settings and audit log (Admin only).
- `wwwroot/login.html`, `register.html`, `activate.html`: Minimal fallback pages for testing the API without the web app.

### 5.6 `tests/`

- `ProjectTracker.UnitTests/Domain/*`: Task workflow, project workflow and time-log rules.
- `ProjectTracker.UnitTests/Application/AccessServiceTests.cs`: Permission rules.
- `ProjectTracker.IntegrationTests/Common/TrackerFactory.cs`: Hosts the real API in memory with a temp SQLite DB, a controllable clock (`factory.Clock.Advance(...)`), captured emails and background jobs off.
- `ProjectTracker.IntegrationTests/Common/TestUsers.cs`, `TrackerApi.cs`: Helpers to create users, log in, create projects, read the DB, and assert status codes (`.ShouldBe(...)`).
- `ProjectTracker.IntegrationTests/<Area>/US*_*.cs`: One file per user story (US1 admin setup … US8 dashboard), plus `SecurityTests`, `RegistrationTests`, `UserDeleteTests`, realtime tests, `Notifications/LocalizationTests` (Arabic names, remembered language, Arabic emails, notification data) and infrastructure tests (health, OpenAPI contract coverage).
- `ProjectTracker.IntegrationTests/Infrastructure/PerformanceTests.cs`: Large data volume tests (`Category=Performance`).
- `ProjectTracker.ArchitectureTests/LayerDependencyTests.cs`: Layer and naming rules (see §4.1).

---

## 6. Frontend file-by-file reference (`POC-frontend/`)

### 6.1 Root

- `package.json`: Dependencies and scripts (`dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`, `e2e`, `format`, `api:types`).
- `.env.example`: `PT_API_BASE_URL` (API origin; also used at **build time** for the hub rewrite) and `PT_COOKIE_SECURE`.
- `next.config.js`: next-intl plugin; rewrites `/bff/hubs/notifications` to the API hub (WebSocket); redirects `/auth/sign-in` → `/sign-in`; `no-store` headers on data pages.
- `tsconfig.json`: Strict TypeScript; `*` → `./src/*` import alias.
- `eslint.config.mjs`: Next and TS rules, bans `any`, **bans physical left/right Tailwind classes** (RTL).
- `tailwind.config.js`, `postcss.config.js`: Theme (brand/navy colours, fonts, dark mode by class).
- `prettier.config.js`: Formatting.
- `vitest.config.mts`: Unit and flow test config (jsdom, `tests/setup.ts`).
- `playwright.config.ts`: E2E config (desktop and 360 px mobile).
- `AGENTS.md`: Generated by `next dev`: warns that this Next.js version differs from older ones.
- `README.md`: Frontend details, env vars, e2e settings.
- `THIRD-PARTY-NOTICES.md`: Licences (Horizon UI template, fonts).
- `.gitattributes`, `.gitignore`: Line endings and ignores.
- `public/manifest.json`, `public/robots.txt`, `public/fonts/`: PWA manifest, robots, self-hosted DM Sans font.

### 6.2 `messages/`: translations

- `en.json`, `ar.json`: Every UI string, by namespace (`common`, `nav`, `auth`, `projects`, `teams`, `tasks`, `myWork`, `time`, `dashboard`, `errors`, `validation`, `enums`, `users`, `profile`, `notifications`). **Both files must have the same keys.**
- `README.md`: Parity rules and the Arabic glossary.

### 6.3 `src/` top level

- `proxy.ts`: Next 16's replacement for middleware. If the `pt_rt` cookie is missing on a protected page, redirect to `/sign-in?next=...`; if signed in and on sign-in/register, redirect away. A UX gate only; real security is in the BFF and API.
- `styles/index.css`: Fonts, Tailwind layers, Arabic font, focus ring.
- `types/images.d.ts`: Image import typings.
- `i18n/locale.ts`: Supported locales (`en`, `ar`), `pt_locale` cookie, `dirOf()` (ar → rtl), locale resolution.
- `i18n/request.ts`: next-intl config: picks the locale, loads `messages/{locale}.json`, time zone UTC.

### 6.4 `src/app/`: routes (Next.js App Router)

Root:
- `layout.tsx`: Root HTML: `lang`/`dir`, status colour CSS variables, early theme script, intl provider and `Providers`.
- `providers.tsx`: React Query client (30 s stale time, no retry on 4xx), Zustand stores, toaster, and the **global "session ended" handler**.
- `page.tsx`: `/` redirects to `/dashboard`.
- `not-found.tsx`, `global-error.tsx`: 404 page and last-resort error page.
- `icon.svg`: App icon.

`(app)/`: signed-in pages. The parentheses mean "route group": the folder name is not in the URL.
- `layout.tsx`: Wraps pages in `AppShell` (sidebar, top bar, notification bell, user menu).
- `error.tsx`: Error boundary that keeps the shell.

| URL | File | Renders |
|---|---|---|
| `/dashboard` | `dashboard/page.tsx` | `features/dashboard/Dashboard` |
| `/projects` | `projects/page.tsx` | `features/projects/ProjectList` |
| `/projects/new` | `projects/new/page.tsx` | `features/projects/ProjectForm` |
| `/projects/[projectId]` | `projects/[projectId]/page.tsx` | `features/projects/ProjectDetail` (tabs: overview, tasks, teams, time) |
| `/projects/[projectId]/tasks/new` | `.../tasks/new/page.tsx` | `features/tasks/TaskForm` (create) |
| `/tasks/[taskId]` | `tasks/[taskId]/page.tsx` | `features/tasks/TaskPage` |
| `/tasks/[taskId]/edit` | `tasks/[taskId]/edit/page.tsx` | `features/tasks/TaskForm` (edit) |
| `/teams/[teamId]` | `teams/[teamId]/page.tsx` | `features/teams/TeamDetail` |
| `/my/tasks` | `my/tasks/page.tsx` | `features/my-work/MyTasks` |
| `/my/available` | `my/available/page.tsx` | `features/my-work/AvailableTasks` |
| `/my/time` | `my/time/page.tsx` | `features/time/MyTime` |
| `/profile` | `profile/page.tsx` | `features/profile/Profile` |
| `/admin/users` | `admin/users/page.tsx` | `features/users/UserList` |

`(public)/`: signed-out pages, wrapped by `layout.tsx` (`PublicShell`) and `error.tsx`.

| URL | Renders |
|---|---|
| `/sign-in` | `features/auth/SignInForm` |
| `/register` | `features/auth/RegisterForm` |
| `/forgot-password` | `features/auth/ForgotPasswordForm` |
| `/activate?email&token` | `features/auth/SetPasswordForm` (activation and invitation) |
| `/reset-password?email&token` | `features/auth/SetPasswordForm` (reset) |
| `/confirm-email?userId&email&token` | `features/auth/ConfirmEmail` |

`bff/`: server-side route handlers (Backend-for-Frontend).
- `bff/api/[...path]/route.ts`: The catch-all proxy `/bff/api/*` → API `/api/*` (see §3.2). **You normally never touch this when adding features.**
- `bff/auth/login/route.ts`: Logs in (sending the site language) and stores the tokens in HttpOnly cookies.
- `bff/auth/logout/route.ts`: Logs out and clears the cookies.
- `bff/auth/session/route.ts`: Makes sure the access cookie is fresh (called before each SignalR connect).

### 6.5 `src/lib/`: shared logic

- `api/client.ts`: Typed API client `api`, `unwrap()`, `ApiError` + `classify()` (status → error kind), `bffPost`.
- `api/schema.d.ts`: **Generated** by `npm run api:types` from the backend OpenAPI YAML. Never edit it by hand.
- `api/types.ts`: Friendly type aliases (`Task`, `Project`, `Comment`, …) and constants (`ROLES`, `PRIORITIES`).
- `api/query-keys.ts`: `qk`: every React Query cache key in one place.
- `api/invalidate.ts`: `invalidate.*`: which caches each kind of change refreshes.
- `bff/cookies.ts`, `bff/guards.ts`, `bff/session.ts`, `bff/upstream.ts`: Server-only BFF helpers (cookies, CSRF guard, refresh-and-retry, safe upstream calls; `siteLanguage()` sets `Accept-Language`).
- `mentions.ts`: Comment mention helpers: `parseMentions` (render chips), `toEditorText` / `toStoredContent` (`@Name` ↔ `@[Name](id)`), `mentionQueryAt`, `matchPeople`.
- `permissions.ts`: UI permission helpers mirroring the backend (`canCreateTask`, `canEditComment`, `managesProject`, …).
- `workflow.ts`: Task and project status transitions (mirrors the Domain rules).
- `forms.ts`: `applyApiError()` maps server validation and conflict errors onto form fields; `errorMessageKey()`.
- `url-state.ts`: `useUrlState()`: filters, tabs and page in the URL.
- `dates.ts`, `duration.ts`, `use-format.ts`: UTC dates, minutes ↔ hours, locale-aware formatting.
- `status-theme.ts`: One colour and icon per status, used everywhere.
- `route-id.ts`: Parse a numeric route id, or show 404.
- `safe-next.ts`: Prevents open redirects in `?next=`.
- `search-params.ts`: Helpers for server-page search params.
- `cx.ts`: Class-name joiner.

### 6.6 `src/stores/`: Zustand (UI state only)

- `StoreProvider.tsx`: Creates the stores per app instance; exposes `useUiStore`, `useToastStore`, `useSessionStore`.
- `ui-store.ts`: Theme, sidebar, mobile nav (persisted to localStorage); `setLocale()`.
- `toast-store.ts`: Toast queue (stores message keys, so toasts re-translate).
- `session-store.ts`: Makes sure the "session ended" redirect happens once.

### 6.7 `src/components/`: shared UI

- `ui/`: The design system, all exported from `ui/index.ts`: `Button`, `Card`, `Badge`/`StatusBadge`/`PriorityBadge`, `Dialog`/`ConfirmDialog`, `Field`/`Input`/`PasswordInput` (show/hide)/`Select`/`Textarea`/`FormError`, `DataTable` and `Pagination` (PrimeReact, server-side paging and sorting), `QueryState` (loading, empty, error, 403 and 404 in one component), `States` (`EmptyState`, `ErrorState`, …), `Skeleton`, `Tabs`, `Toast`/`useToast`, `ConflictBanner` (409), `DateFilter`, `StatusDistribution`, `useMessage`.
- `shell/`: Layout: `AppShell`, `PublicShell`, `Sidebar`, `MobileNav`, `Topbar`, `NavLinks`, **`nav-items.ts` (sidebar menu entries and which roles see them)**, `LanguageSwitcher` (with `remember`, also saves the language on the account), `ThemeToggle`, `Logo`, `UserMenu`.
- `charts/`: ApexCharts wrappers: `BarChart`, `LineChart`, `ChartCard` (chart and table toggle), `DataTable` (table view), `Apex` (client-only loader), `options.ts`, `palette.ts`, `types.ts`, `useChartTheme.ts`.
- `errors/ErrorFallback.tsx`: Shared error boundary UI.

### 6.8 `src/features/`: one folder per area

Each folder follows the same pattern: **`hooks.ts`** (React Query queries and mutations),
**`schemas.ts`** (zod form schemas) and **components**.

- `auth/`: `SignInForm`, `RegisterForm`, `ForgotPasswordForm`, `SetPasswordForm`, `ConfirmEmail`, `PasswordRules`, `AuthNotice`. `hooks.ts` has `useMe`, `useSignIn`, `useSignOut`, …; `me.ts` has `useCurrentUser()`; `sign-in-reasons.ts`.
- `dashboard/`: `Dashboard` (cards and charts chosen by role scope), `DashboardFilters`, `hooks.ts`, `url-filters.ts`.
- `projects/`: `ProjectList`, `ProjectForm`, `ProjectDetail` (tabs), `ProjectStatusControl`, `ArchiveProjectButton`, `hooks.ts`, `schemas.ts`.
- `teams/`: `ProjectTeams` (project tab), `TeamDetail`, `TeamFormDialog`, `hooks.ts`, `schemas.ts`.
- `tasks/`: `TaskPage` → `TaskDetail` (status, assignee, history, comments), `TaskForm` (create/edit; `taskSchemaFor()` blocks new past dates), `ProjectTasks` + `TaskFilters` + `TaskTable`, `TaskStatusControl`, `AssigneeControl`, `Comments` (mention chips), `MentionTextarea` (`@` suggestions, keyboard combobox), `HistoryList`, `hooks.ts`, `schemas.ts`, `url-filters.ts`.
- `my-work/`: `MyTasks`, `AvailableTasks`, `TakeTaskButton`, `hooks.ts`.
- `time/`: `MyTime`, `TaskTimeLogs`, `LogTimeDialog`, `TimeEntryActions`, `hooks.ts`, `schemas.ts`.
- `notifications/`: `connection.ts` (the single SignalR connection; `subscribe()`, `watchTask()`), `realtime.ts` (`useNotificationStream`: refetch and toast on push), `text.ts` (`useNotificationText`: the notification sentence in the current language from its `data`), `NotificationBell`, `hooks.ts`.
- `profile/`: `Profile` (photo, details incl. Arabic names and language, email preferences), `AccountSecurity` (email change; two-step password change with code countdown, resend and cancel), `Section`, `UserAvatar` (photo or first+last initials), `hooks.ts`, `schemas.ts`.
- `users/` (Admin): `UserList`, `UserFormDialog`, `UserRowActions`, `hooks.ts`, `schemas.ts`.

### 6.9 `tests/`

- `setup.ts`: Test setup: mocks `next/navigation` and SignalR, starts MSW, resets state after each test.
- `render.tsx`: `renderApp(ui, { role, locale, url })` renders with the real providers and translations as a given role.
- `navigation.ts`, `signalr.ts`: Controllable fakes for the router and SignalR.
- `msw/handlers.ts`: **In-memory fake of every `/bff/api/*` endpoint.** Add handlers for new endpoints here.
- `msw/fixtures.ts`: Seed data (4 users by role, 2 projects, teams, tasks, comments, time logs); fixed "now" of 2026-12-05.
- `msw/server.ts`: MSW server.
- `unit/*.test.ts`: Pure-logic tests: API client, BFF routes, proxy, permissions, workflow, forms, dates, stores, i18n parity.
- `flows/*.test.tsx`: User-journey tests that render real feature components against MSW (one per user story).
- `e2e/*.spec.ts`: Playwright tests against the real running app and API (sessions, projects, tasks, time, dashboard, accessibility, RTL).

---

## 7. How to add a new feature

Example used below: **"task checklist items"** (a task has a list of items you can tick).
Adapt the names to your feature. Work from the inside out: Domain → Application →
Infrastructure → Api → contract → frontend.

### 7.1 Backend

1. **Entity:** add `Domain/Entities/ChecklistItem.cs` (`Id`, `TaskId`, `Text`, `IsDone`, …).
   Implement `ITimestamped` if you want automatic timestamps. Add an `int Version` if concurrent
   edits matter. Put any pure rules in `Domain/Specifications/`, and enums in `Domain/Enums/Enums.cs`.
2. **DbSet:** add `DbSet<ChecklistItem> ChecklistItems { get; }` to
   `Application/Abstractions/Persistence/IAppDbContext.cs` **and** the matching property to
   `Infrastructure/Persistence/Context/AppDbContext.cs`.
3. **EF mapping:** add `Infrastructure/Persistence/Configurations/ChecklistConfiguration.cs`
   (lengths, indexes, FK to the task). It is picked up automatically.
4. **Migration** (from `POC-backend/`, with the API stopped):
   ```bash
   dotnet ef migrations add AddChecklistItems --project src/ProjectTracker.Infrastructure --startup-project src/ProjectTracker.Api --output-dir Persistence/Migrations
   ```
   Afterwards, delete any leftover `design-time.db*` files in `src/ProjectTracker.Api`. The migration is applied automatically on the next start.
5. **DTOs:** `Application/Features/Tasks/DTOs/ChecklistDtos.cs`: a request class with data
   annotations (`[Required]`, `[StringLength]`) and a response `record`.
6. **Service:** `Application/Features/Tasks/ChecklistService.cs`:
   - inject `IAppDbContext`, `AccessService`, and `INotificationPublisher`/`AuditService` if needed;
   - start each method with the permission check:
     `var ctx = await access.GetProjectContextAsync(task.ProjectId, ct); if (ctx is not { CanSee: true }) return Errors.NotFound("Task");`
   - return `Result<T>`/`Result` with `Errors.*`, never throw for business failures;
   - check `Version` with `ExpectVersion`, and refuse changes to archived items with `Errors.Conflict`.
7. **Register** the service in `Application/DependencyInjection.cs` (`services.AddScoped<ChecklistService>();`).
8. **Endpoints:** add `Api/Endpoints/Tasks/ChecklistEndpoints.cs` with a
   `MapChecklistEndpoints(this IEndpointRouteBuilder app)` extension. Keep every handler a single line:
   call the service, then `.ToHttp()`. Add `.WithTags/.WithName/.WithSummary/.Produces<T>()`. Use
   `.RequireAuthorization(Policies.AdminOnly)` for Admin-only routes, and `.AllowAnonymous()` only for public ones.
9. **Map them** in `Api/Extensions/EndpointRouteBuilderExtensions.cs` (`app.MapChecklistEndpoints();`).
10. **Contract:** add the paths and schemas to
    `specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml`. An integration test fails if the
    contract and the served endpoints disagree, and the frontend types are generated from this file.
11. **Live updates (optional):** for live pushes, follow the comments pattern in
    `Infrastructure/Realtime/RealtimeInterceptor.cs` and `NotificationHub.cs`.
    **Notification or email (optional):** add a `NotificationType` (append it, never insert), call
    `notifications.Notify(..., data)` with the values the sentence needs (`NotificationData` keys), and add
    `notifications.types.<Type>.title/message` to both message files. For email, add the template in
    **both** `Infrastructure/Email/Templates/en/` and `ar/`, plus a key in `EmailTemplateKeys`.
12. **Tests:**
    - unit tests for any new Domain rule (`tests/ProjectTracker.UnitTests/Domain`);
    - integration tests (`tests/ProjectTracker.IntegrationTests/Tasks/...`) using `TrackerFactory`,
      `TestUsers` and `TrackerApi`. Cover the happy path, 404 for outsiders, 403 for the wrong
      role, 400 for validation, and 409 for conflicts.
    - Run `dotnet test ProjectTracker.slnx`. The architecture tests also confirm you respected the layers.

### 7.2 Frontend

1. **Regenerate types:** `npm run api:types` (updates `src/lib/api/schema.d.ts`). Add friendly
   aliases in `src/lib/api/types.ts` (`export type ChecklistItem = S['ChecklistItem'];`).
2. **Cache keys:** add a key in `src/lib/api/query-keys.ts`
   (`taskChecklist: (id: number) => ['task', id, 'checklist'] as const`). Nesting it under
   `['task', id]` means invalidating the task also refreshes it. Add an entry in
   `src/lib/api/invalidate.ts` if several caches must refresh together.
3. **Hooks:** in `src/features/tasks/hooks.ts` (or a new `src/features/<area>/hooks.ts`):
   `useChecklist` (`useQuery` + `unwrap(api.GET(...))`) and mutations
   (`useMutation` + `unwrap(api.POST/PUT/DELETE(...))`, then `onSuccess` → invalidate).
   **No BFF change is needed:** the catch-all proxy forwards any `/api/*` path.
4. **Form schema:** zod schema in `schemas.ts`, using message keys such as `'validation.required'`
   and matching the backend limits.
5. **Component:** e.g. `src/features/tasks/Checklist.tsx`. Use `components/ui` (`Button`,
   `Field`, `QueryState`, `ConfirmDialog`, `useToast`). Use `applyApiError()` for server
   validation errors, and `ConflictBanner` for 409s on versioned records. Mount it where it belongs
   (e.g. in `TaskDetail.tsx`).
6. **Permissions:** add a helper in `src/lib/permissions.ts` that mirrors the backend rule, and use
   it to show or hide actions.
7. **New page (only if needed):** create `src/app/(app)/<route>/page.tsx` that just renders your
   feature component. Add a sidebar entry in `src/components/shell/nav-items.ts` (with `roles` to
   restrict it), and add the nav label to both message files.
8. **Text:** add every string to **both** `messages/en.json` and `messages/ar.json` under the same keys.
   Use logical CSS classes (`ms-2`, not `ml-2`).
9. **Tests:**
   - `tests/msw/handlers.ts` (+ `fixtures.ts`): fake the new endpoints in memory;
   - `tests/unit/permissions.test.ts`: the new permission helper;
   - `tests/flows/<story>.test.tsx`: render with `renderApp(<TaskDetail taskId={3} />, { role: 'member' })`
     and walk through the user story;
   - optionally `tests/e2e/*.spec.ts`.
   - Run `npm run typecheck && npm run lint && npm test`.

### 7.3 Final checklist

- [ ] Entity, DbSet (both files), EF configuration, migration
- [ ] DTOs with validation attributes; service with `AccessService` checks and `Result` errors
- [ ] Service registered in DI; endpoints mapped
- [ ] OpenAPI YAML updated; `npm run api:types` run
- [ ] Backend unit and integration tests pass
- [ ] Query key, hooks, zod schema, component, permission helper
- [ ] `en.json` + `ar.json` updated together
- [ ] MSW handlers, flow tests, lint and typecheck pass

### 7.4 Changing an existing feature

1. Find the endpoint in `Api/Endpoints/<Area>`, which leads you to the service method in
   `Application/Features/<Area>`. Most changes live in the service.
2. If request or response shapes change: update the DTO **and** the OpenAPI YAML, then run `npm run api:types`.
3. If a permission rule changes: update `AccessService*` (backend) **and** `lib/permissions.ts` (frontend).
4. If workflow rules change: update `Domain/Specifications/*Workflow.cs` **and** `src/lib/workflow.ts`.
5. If you remove an endpoint: also remove its hook, its MSW handler, its row in the YAML, and its tests on both sides.

---

## 8. Gotchas and known doc mismatches

- **README says "JWT", but the tokens are opaque.** They are ASP.NET Identity bearer tokens (not decodable JWTs).
- **Port:** `POC-backend/docs/project-tracker.md` mentions port 5090; the real default is **5112**.
- **`POC-backend/README.md` is the product spec**, not a run guide. Use the root `README.md` or `docs/project-tracker.md`.
- **404 vs 403 is deliberate:** you get 404 for things you are not allowed to see, and 403 for actions you may not perform on things you can see.
- **`TreatWarningsAsErrors` is on:** an unused variable or nullable warning fails the build.
- **`PT_API_BASE_URL` must be set when you run `npm run build`**, because the SignalR rewrite is fixed at build time.
- **Do not edit `schema.d.ts` or `Migrations/` by hand.** Both are generated.
- **Do not reuse removed enum numbers** (`WorkTaskStatus` 3, 4, 7).
- **Frontend permission checks only hide buttons.** Always enforce the rule in the backend service.
- **Empty folders** (`Commands/`, `Queries/`, `Validators/`, `Repositories/`, …) are unused placeholders. Do not assume a CQRS or repository pattern exists.
- **Next.js 16** differs from older versions (`proxy.ts`, async `params`). Check `node_modules/next/dist/docs/` before using unfamiliar APIs.
- **Two languages everywhere:** a new email needs an `en/` and an `ar/` template; a new notification type needs `data` plus `notifications.types.*` strings, or it falls back to English text.
- **Profile sections send the full profile:** `PUT /api/users/me/profile` replaces every plain field, so each section sends the whole body built from the current user (`profileBody()` in `features/profile/hooks.ts`).
- **Password changes need the emailed code:** in Development open the `password-change-code` `.eml` in `App_Data/mail/`. The code lasts 5 minutes.
- **Mentions are stored inside the comment text** as `@[Name](userId)`; there is no mentions table. Only project members (and the PM) are ever notified.
- **Specs are kept in step with the code:** the latest changes are recorded in `specs/002-.../tasks.md` Phase 14 and `specs/003-.../tasks.md` Phase 12.
