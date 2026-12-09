---
description: "Task list for Project Tracker MVP"
---

# Tasks: Project Tracker MVP

**Input**: Design documents from `/specs/002-project-tracker-mvp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/project-tracker-api.yaml, quickstart.md

**Tests**: REQUIRED — Constitution III (Test-First, NON-NEGOTIABLE) and spec SC-003/SC-008. In
every story phase the tests are written first and must fail before implementation starts.

**Organization**: Tasks are grouped by user story so each story is an independently testable
increment. Paths are relative to the repository root. `Api/` below means
`src/ProjectTracker.Api/`; `Tests/` means `tests/ProjectTracker.Tests/`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: User story from spec.md (US1–US8)
- Field rules are cited as `data-model.md Entity.Field` instead of being restated.

---

## Phase 1: Setup

- [X] T001 Create `src/ProjectTracker.Api` (`dotnet new webapi -f net11.0`), `tests/ProjectTracker.Tests` (`dotnet new xunit -f net11.0`), solution `ProjectTracker.slnx` with both projects, and a test → API project reference
- [X] T002 Add packages to src/ProjectTracker.Api/ProjectTracker.Api.csproj: Microsoft.AspNetCore.Identity.EntityFrameworkCore 11.0.0, Microsoft.EntityFrameworkCore.Sqlite 11.0.0, Microsoft.EntityFrameworkCore.Design 11.0.0, MailKit; add Microsoft.AspNetCore.Mvc.Testing 11.0.0 to tests/ProjectTracker.Tests/ProjectTracker.Tests.csproj; enable `TreatWarningsAsErrors` in both projects
- [X] T003 [P] Create local tool manifest `.config/dotnet-tools.json` with dotnet-ef 11.0.0 (research R7)
- [X] T004 [P] Remove template sample code from src/ProjectTracker.Api/Program.cs and the template test in tests/ProjectTracker.Tests/; add `App_Data/` to `.gitignore`; add sections `ConnectionStrings:Tracker`, `Auth` (token lifetimes), `Email` (Mode=File, From, Smtp:*), `Seed` (empty placeholders), `Cors:AllowedOrigins`, `BackgroundJobs:Enabled` to src/ProjectTracker.Api/appsettings.json

---

## Phase 2: Foundational (blocks every story)

- [X] T005 [P] Create all enums per `data-model.md` Enums (SystemRole, ProjectStatus, Priority, TaskStatus, NotificationType, EmailCategory incl. essential/non-essential split, EmailStatus) in src/ProjectTracker.Api/Domain/Enums.cs
- [X] T006 [P] Create AppUser (extends IdentityUser) in src/ProjectTracker.Api/Domain/Entities/AppUser.cs with fields per `data-model.md` AppUser.FirstName, AppUser.LastName, AppUser.DisplayName, AppUser.PhoneNumber, AppUser.JobTitle, AppUser.TimeZone, AppUser.PreferredLanguage, AppUser.PhotoFileName, AppUser.Role, AppUser.IsActive, AppUser.PendingEmail, AppUser.NotificationPreferences, AppUser.CreatedAt, AppUser.UpdatedAt
- [X] T007 [P] Create Notification, EmailOutboxMessage, EmailSettings and AuditLog entities in src/ProjectTracker.Api/Domain/Entities/ per `data-model.md` Notification (all fields), EmailOutboxMessage (all fields), EmailSettings.DisabledCategories, AuditLog (all fields)
- [X] T008 Create AppDbContext (`IdentityDbContext<AppUser>`) in src/ProjectTracker.Api/Infrastructure/Persistence/AppDbContext.cs with UtcDateTimeConverter.cs (research R7), a convention that marks every `Version` property as concurrency token and increments it on update, `DeleteBehavior.Restrict` for all FKs, and configurations in Infrastructure/Persistence/Configurations/ for T006–T007 entities: max lengths/required per `data-model.md` AppUser.FirstName, AppUser.LastName, AppUser.DisplayName, AppUser.PhoneNumber, AppUser.JobTitle, AppUser.PreferredLanguage, Notification.Title, Notification.Message, EmailOutboxMessage.LastError; JSON columns for AppUser.NotificationPreferences and EmailSettings.DisabledCategories; index per `data-model.md` Notification.CreatedAt and AuditLog.CreatedAt
- [X] T009 Generate migration `InitialIdentity` with `dotnet ef migrations add` into src/ProjectTracker.Api/Infrastructure/Persistence/Migrations/
- [X] T010 [P] Create Result type and Problem mapping (400 camelCase field keys, 403, 404, 409; research R11) in src/ProjectTracker.Api/Common/Errors/Result.cs and Common/Errors/ProblemMapping.cs, and `Page<T>` + `PageQuery` (page ≥ 1, pageSize 1–100, default 20) in Common/Paging.cs
- [X] T011 Configure Identity in src/ProjectTracker.Api/Infrastructure/Identity/IdentitySetup.cs: `AddIdentityApiEndpoints<AppUser>` with roles, bearer token 15 min / refresh 7 days (research R4), `RequireConfirmedEmail`, lockout per `data-model.md` AppUser lockout fields, token providers "PasswordReset" (60 min) and "Invitation" (72 h) (research R5); AdminSeeder.cs creates the initial Admin from `Seed:AdminEmail`/`Seed:AdminPassword` when no Admin exists (FR-002)
- [X] T012 [P] Create CurrentUser accessor in src/ProjectTracker.Api/Common/CurrentUser.cs and ActiveUserMiddleware in Common/Access/ActiveUserMiddleware.cs that rejects authenticated requests from users failing `data-model.md` AppUser.IsActive, cached 30 s (research R4)
- [X] T013 [P] Create email infrastructure in src/ProjectTracker.Api/Infrastructure/Email/: IEmailSender.cs, FileEmailSender.cs (writes .eml to App_Data/mail), SmtpEmailSender.cs (MailKit, `Email:Mode=Smtp`), EmailTemplates/ (embedded HTML, `{{placeholder}}` with HTML encoding) for Invitation, PasswordReset, EmailChange, TaskAssignment, TaskReassignment, DueDateReminder, ProjectMembership; EmailOutbox.cs `Enqueue(...)` that only adds an EmailOutboxMessage to the current DbContext and skips categories disabled per `data-model.md` EmailSettings.DisabledCategories or AppUser.NotificationPreferences (essential categories always sent) (research R9, R10)
- [X] T014 Create OutboxDispatcher BackgroundService in src/ProjectTracker.Api/Infrastructure/BackgroundJobs/OutboxDispatcher.cs: 10 s poll, public `ProcessOnceAsync()`, retry/backoff/status per `data-model.md` EmailOutboxMessage.Status, EmailOutboxMessage.RetryCount, EmailOutboxMessage.NextAttemptAt, EmailOutboxMessage.LastError (no secrets in LastError); registered only when `BackgroundJobs:Enabled=true`
- [X] T015 [P] Create NotificationService.Notify(...) in src/ProjectTracker.Api/Features/Notifications/NotificationService.cs (adds rows to the current DbContext, never to the actor, per `data-model.md` Notification.RecipientId and Notification.RelatedEntityType) and AuditService.Record(...) in Features/Admin/AuditService.cs per `data-model.md` AuditLog.Action, AuditLog.OldValues, AuditLog.NewValues (strip password/token properties)
- [X] T016 Create AccessService skeleton in src/ProjectTracker.Api/Common/Access/AccessService.cs: loads caller identity and system role, `IsAdmin`, and a `LoadProjectContextAsync(projectId)` returning IsAdmin/IsProjectManager/IsMember/TeamLeaderOf (filled as entities arrive in later stories) (research R6)
- [X] T017 Compose src/ProjectTracker.Api/Program.cs: SQLite with `Foreign Keys=True;Default Timeout=30`, `PRAGMA journal_mode=WAL` and `Database.Migrate()` at startup, AdminSeeder, Identity, fallback policy = authenticated, `AdminOnly` policy, rate limiter policy "auth" (10/min per IP), `AddValidation`, ProblemDetails + exception handler + status code pages, OpenAPI with bearer scheme, `/health`, CORS from config, HTTPS/HSTS outside Development, `TimeProvider.System`, ActiveUserMiddleware, feature endpoint mapping, `public partial class Program;` (research R7, R11, R12, R17)
- [X] T018 Implement `POST /api/auth/login` (rate limited, generic 401 for wrong/inactive/locked/unconfirmed), `POST /api/auth/refresh`, `POST /api/auth/logout` (updates security stamp), `GET /api/auth/me` in src/ProjectTracker.Api/Features/Auth/AuthEndpoints.cs, AuthService.cs, AuthDtos.cs per contracts/project-tracker-api.yaml
- [X] T019 Create test infrastructure in tests/ProjectTracker.Tests/Integration/: TrackerFactory.cs (temp SQLite file per instance, migrations, stepping TimeProvider, CapturingEmailSender, `BackgroundJobs:Enabled=false`, seeded Admin), TestUsers.cs (create confirmed users of any role via UserManager, add to projects/teams, return an authenticated HttpClient), CapturingEmailSender.cs, Json helpers for Problem Details field keys
- [X] T020 [P] Write and pass tests/ProjectTracker.Tests/Integration/InfrastructureTests.cs: `/health` 200; `PRAGMA foreign_keys` = 1; `/api/auth/me` without token 401; login good → 200 tokens, bad password and unknown email → identical 401; refresh works; logout invalidates refresh; `/openapi/v1.json` served; validation errors use camelCase keys

**Checkpoint**: `dotnet test ProjectTracker.slnx` green; the Admin can sign in.

---

## Phase 3: User Story 1 - Admin sets up people and projects (P1) 🎯 MVP

**Goal**: Admin manages users (invitation onboarding) and creates projects with a Project Manager.
**Independent test**: Admin creates a PM via invitation, PM accepts and signs in, Admin creates project WEB for that PM; duplicate key and non-Admin creation are refused; last Admin is protected.

### Tests (write first, must fail)

- [X] T021 [P] [US1] Integration tests in tests/ProjectTracker.Tests/Integration/US1_AdminSetupTests.cs covering spec US1 scenarios 1–7 plus: invitation email captured and `accept-invitation` activates the account; reusing the invitation link → 400; resend invitation 202 (409 once accepted); Admin user list filters (role, isActive, search) and paging; `GET /api/users/{id}` 404 for a user sharing no project; audit entries for user creation, role change and deactivation; project list scoping (PM sees only own); PM edits own project, 403 changing projectManagerId, 409 on stale version; project status New→Active requires an active PM; archive is Admin-only and makes the project read-only
- [X] T022 [P] [US1] Unit tests in tests/ProjectTracker.Tests/Unit/ProjectWorkflowTests.cs for every transition in `data-model.md` Project status transitions, incl. Active requires PM, Close blocked by open tasks unless Admin override, Archived terminal, PM cannot archive or reopen

### Implementation

- [X] T023 [P] [US1] Create Project and ProjectMember entities in src/ProjectTracker.Api/Domain/Entities/ per `data-model.md` Project.Key, Project.Name, Project.Description, Project.Status, Project.Priority, Project.StartDate, Project.TargetEndDate, Project.CompletedAt, Project.ProjectManagerId, Project.CreatedById, Project.NextTaskNumber, Project.IsArchived, Project.Version and ProjectMember.ProjectId, ProjectMember.UserId, ProjectMember.AddedById, ProjectMember.IsActive
- [X] T024 [US1] Configure Project/ProjectMember in src/ProjectTracker.Api/Infrastructure/Persistence/Configurations/ (unique normalized index per `data-model.md` Project.Key; unique (ProjectMember.ProjectId, ProjectMember.UserId); lengths per Project.Name, Project.Description) and add migration `AddProjects`
- [X] T025 [P] [US1] Implement ProjectWorkflow in src/ProjectTracker.Api/Domain/ProjectWorkflow.cs per `data-model.md` Project status transitions (open-task count passed in as a parameter)
- [X] T026 [US1] Implement user administration in src/ProjectTracker.Api/Features/Users/UserService.cs, UserDtos.cs, UserEndpoints.cs: list (AdminOnly, filters, paging), create (AdminOnly; validation per `data-model.md` AppUser.Email, AppUser.FirstName, AppUser.LastName, AppUser.DisplayName, AppUser.JobTitle, AppUser.TimeZone; Identity role mirrors AppUser.Role; enqueue Invitation email; audit), get (Admin, self, or shares an active project, else 404), put (AdminOnly; last-active-Admin rule FR-003; audit role change), `PATCH status` (AdminOnly; last-active-Admin rule; deactivation updates security stamp; audit), resend invitation (409 if already accepted)
- [X] T027 [US1] Implement `POST /api/auth/accept-invitation` in src/ProjectTracker.Api/Features/Auth/AuthService.cs and AuthEndpoints.cs (Invitation token provider; sets password and confirms email; single use; rate limited)
- [X] T028 [US1] Extend AccessService in src/ProjectTracker.Api/Common/Access/AccessService.cs with project context from ProjectMember and Project.ProjectManagerId: `CanSeeProject` (Admin, PM of project, active member), `CanManageProject` (Admin or its PM)
- [X] T029 [US1] Implement project create/list/get in src/ProjectTracker.Api/Features/Projects/ProjectService.cs, ProjectDtos.cs, ProjectEndpoints.cs: create (AdminOnly; key normalization and 409 duplicate per `data-model.md` Project.Key; PM must be an active user with SystemRole ProjectManager or Admin per Project.ProjectManagerId; date rule per Project.TargetEndDate; PM auto-added as ProjectMember; notify `ProjectManagerAssigned`; audit), list (scoped, status/search filters, `includeArchived` Admin-only, paging), get detail (404 out of scope; memberCount — teamCount/taskCounts added by US2/US3)
- [X] T030 [US1] Implement project update, status and archive in src/ProjectTracker.Api/Features/Projects/ProjectService.cs and ProjectEndpoints.cs: update (Admin or PM; only Admin may change PM; 409 on stale `data-model.md` Project.Version), `PATCH status` via ProjectWorkflow (sets/clears Project.CompletedAt; open-task count = 0 until US3 wires it), archive (AdminOnly; sets Project.IsArchived and status Archived; archived projects reject updates with 409); audit all status changes
- [X] T031 [US1] Run `dotnet test ProjectTracker.slnx`; US1 tests green

**Checkpoint**: MVP increment 1 — people and projects can be set up.

---

## Phase 4: User Story 2 - Project Manager builds the project team (P1)

**Goal**: Project membership and teams with Team Leaders.
**Independent test**: PM adds members, creates a team with a leader and members; duplicates, non-project users and other managers are refused; Team Leader manages only their own team.

### Tests (write first, must fail)

- [X] T032 [P] [US2] Integration tests in tests/ProjectTracker.Tests/Integration/US2_TeamTests.cs covering spec US2 scenarios 1–5 and 7 (scenario 6 needs tasks; covered in T040): add member notifies the user; re-adding a removed member reactivates it; removing a member deactivates their team memberships and keeps history; team leader must have SystemRole TeamLeader and be a project member; leader auto-joins the team; team name unique per project (409); team update stale version 409; team archive; members list shows each member's teams; project detail teamCount

### Implementation

- [X] T033 [P] [US2] Create Team and TeamMember entities in src/ProjectTracker.Api/Domain/Entities/ per `data-model.md` Team.ProjectId, Team.Name, Team.Description, Team.TeamLeaderId, Team.IsArchived, Team.Version and TeamMember.TeamId, TeamMember.UserId, TeamMember.AddedById, TeamMember.IsActive; configure (unique per `data-model.md` Team.Name within project among non-archived teams; unique (TeamMember.TeamId, TeamMember.UserId)) and add migration `AddTeams`
- [X] T034 [US2] Implement MembershipService in src/ProjectTracker.Api/Features/Projects/MembershipService.cs with endpoints in ProjectEndpoints.cs: list members with teams; add (Admin or PM; user must satisfy `data-model.md` AppUser.IsActive; duplicate 409; reactivate per ProjectMember.IsActive; notify `ProjectMemberAdded`; enqueue ProjectMembership email; audit); remove (Admin or PM; deactivate ProjectMember.IsActive and all TeamMember.IsActive in the project; clear Team.TeamLeaderId if they led a team; notify `ProjectMemberRemoved`; audit; open-task rule added in T048)
- [X] T035 [US2] Extend AccessService in src/ProjectTracker.Api/Common/Access/AccessService.cs with `TeamLeaderOf` from Team.TeamLeaderId and `CanManageTeamMembers(team)` (Admin, project PM, or that team's leader)
- [X] T036 [US2] Implement TeamService in src/ProjectTracker.Api/Features/Teams/TeamService.cs, TeamDtos.cs, TeamEndpoints.cs: list/create (Admin or PM), get detail (members; workload filled by T048/T059), update (Admin or PM; leader rule per `data-model.md` Team.TeamLeaderId; 409 on stale Team.Version), archive (Admin or PM), add/remove team members (`CanManageTeamMembers`; user must be an active project member; duplicate 409; notify `TeamMemberAdded`/`TeamMemberRemoved`) *(rules changed by T089, T091, T096: outsiders join via Admin/PM, one team per project, removal Admin/PM only and also leaves the project)*
- [X] T037 [US2] Add teamCount to project detail in src/ProjectTracker.Api/Features/Projects/ProjectService.cs; run `dotnet test`; US1–US2 green

---

## Phase 5: User Story 3 - Create, assign and progress tasks (P1)

**Goal**: Task CRUD, assignment rules, fixed workflow with history, filtering.
**Independent test**: PM creates WEB-1, assigns a member, moves it to Closed via Resolved, history shows each change; TL cannot assign outside their team; Closed requires Resolved.

### Tests (write first, must fail)

- [X] T038 [P] [US3] Unit tests in tests/ProjectTracker.Tests/Unit/TaskWorkflowTests.cs for every row of `data-model.md` Task status transitions, override by Admin/PM only, Members only on own tasks, ResolvedAt set on Resolved and cleared on Reopened *(statuses replaced by the five-status workflow in T097)*
- [X] T039 [P] [US3] Unit tests in tests/ProjectTracker.Tests/Unit/AccessServiceTests.cs for the `data-model.md` "Derived rules" table: create/edit tasks, assign (TL own team only; assignee must be an active project member), change status, and "system role caps membership rights"
- [X] T040 [P] [US3] Integration tests in tests/ProjectTracker.Tests/Integration/US3_TaskTests.cs covering spec US3 scenarios 1–9 plus: keys WEB-1, WEB-2 sequential; list filters (team, assignee incl. `me`/`none`, multi status/priority, due range), search by title and exact key, every sort option, paging; `/api/tasks/mine`; stale version 409; archive hides task from lists; due-date change notifies assignee; project close with open tasks 409 and Admin override succeeds; removing a member with open tasks 409 listing them and `openTasks=unassign` succeeds (spec US2 scenario 6); project detail taskCounts

### Implementation

- [X] T041 [P] [US3] Create WorkTask, TaskStatusHistory and TaskAssignmentHistory entities in src/ProjectTracker.Api/Domain/Entities/ per `data-model.md` WorkTask.ProjectId, WorkTask.TeamId, WorkTask.Number, WorkTask.Key, WorkTask.Title, WorkTask.Description, WorkTask.Status, WorkTask.Priority, WorkTask.AssigneeId, WorkTask.ReporterId, WorkTask.StartDate, WorkTask.DueDate, WorkTask.EstimatedMinutes, WorkTask.Labels, WorkTask.AllowSelfAssignment, WorkTask.ResolvedAt, WorkTask.IsArchived, WorkTask.Version, TaskStatusHistory (all fields incl. TaskStatusHistory.Note) and TaskAssignmentHistory (all fields incl. TaskAssignmentHistory.Kind)
- [X] T042 [US3] Configure task entities in src/ProjectTracker.Api/Infrastructure/Persistence/Configurations/ (unique `data-model.md` WorkTask.Key; JSON WorkTask.Labels; indexes listed under WorkTask; lengths per WorkTask.Title, WorkTask.Description, TaskStatusHistory.Note) and add migration `AddTasks`
- [X] T043 [P] [US3] Implement TaskWorkflow (incl. "open" status set) in src/ProjectTracker.Api/Domain/TaskWorkflow.cs and StatusGroups in Domain/StatusGroups.cs per `data-model.md` Task status transitions and spec US8 scenario 6 *(StatusGroups removed in T097)*
- [X] T044 [US3] Extend AccessService in src/ProjectTracker.Api/Common/Access/AccessService.cs with `CanCreateTask(project, teamId)`, `CanEditTask`, `CanAssign(task, assignee)`, `CanChangeStatus(task, override)` per `data-model.md` Derived rules
- [X] T045 [US3] Implement TaskService core in src/ProjectTracker.Api/Features/Tasks/TaskService.cs and TaskDtos.cs: create (key from Project.NextTaskNumber per `data-model.md` WorkTask.Key, research R8; validation per WorkTask.Title, WorkTask.Description, WorkTask.EstimatedMinutes, WorkTask.Labels, WorkTask.DueDate; team must belong to the project per WorkTask.TeamId; TL must use own team; initial history entry; optional assignee via assignment flow), get (404 out of scope; isOverdue), update (409 on stale WorkTask.Version; notify `TaskDueDateChanged` when due date changes), archive (WorkTask.IsArchived), list with filters/sort/search/paging, `mine`
- [X] T046 [US3] Implement status change and assignment in src/ProjectTracker.Api/Features/Tasks/TaskService.cs: status via TaskWorkflow with TaskStatusHistory rows and WorkTask.ResolvedAt handling, notify `TaskStatusChanged`; assign/reassign/unassign with TaskAssignmentHistory rows, notifications `TaskAssigned`/`TaskReassigned`/`TaskUnassigned`, enqueue TaskAssignment/TaskReassignment emails; history query (status + assignment, oldest first)
- [X] T047 [US3] Map task endpoints (list/create under project, mine, get, put, status, assignee, archive, history) in src/ProjectTracker.Api/Features/Tasks/TaskEndpoints.cs per contracts/project-tracker-api.yaml
- [X] T048 [US3] Wire tasks into earlier features: open-task count in ProjectService close/resolve (src/ProjectTracker.Api/Features/Projects/ProjectService.cs); open-task 409 + `openTasks=unassign` in MembershipService.cs; taskCounts and estimatedMinutes in project detail; open tasks and estimated minutes per member in TeamService.cs detail
- [X] T049 [US3] Run `dotnet test`; US1–US3 green

**Checkpoint**: All P1 stories done — usable tracker core.

---

## Phase 6: User Story 4 - Members pick up and work on tasks (P2)

**Goal**: Self-assignment, member status updates, comments.
**Independent test**: Member self-assigns an eligible task, moves it to Active (In Progress before T097), comments; ineligible/other-project tasks refused; concurrent self-assign yields one winner.

### Tests (write first, must fail)

- [X] T050 [P] [US4] Integration tests in tests/ProjectTracker.Tests/Integration/US4_MemberWorkTests.cs covering spec US4 scenarios 1–8: concurrent self-assign via `Task.WhenAll` (exactly one 200, one 409); `/api/tasks/available` lists only eligible tasks; comment notifications skip the author; edit/delete allowed at 14 min and refused at 16 min (stepping clock); PM/Admin moderation; comments paging; `canEdit` flag

### Implementation

- [X] T051 [P] [US4] Create TaskComment entity in src/ProjectTracker.Api/Domain/Entities/TaskComment.cs per `data-model.md` TaskComment.Content, TaskComment.CreatedAt, TaskComment.IsDeleted (plus DeletedById), configure, add migration `AddComments`
- [X] T052 [US4] Implement self-assign (single conditional `ExecuteUpdate` per research R8 on `data-model.md` WorkTask.AssigneeId and WorkTask.AllowSelfAssignment; open status only; assignment history; notify `TaskSelfAssigned` to reporter and team leader) and `GET /api/tasks/available` in src/ProjectTracker.Api/Features/Tasks/TaskService.cs and TaskEndpoints.cs
- [X] T053 [US4] Implement CommentService and endpoints in src/ProjectTracker.Api/Features/Comments/CommentService.cs and CommentEndpoints.cs: list (task visibility), create (notify assignee and reporter except author, `TaskCommented`), edit/delete within the window per `data-model.md` TaskComment.CreatedAt (author), moderation delete (Admin or project PM), soft delete per TaskComment.IsDeleted
- [X] T054 [US4] Run `dotnet test`; US1–US4 green

---

## Phase 7: User Story 5 - Log time against tasks (P2)

**Goal**: Time logs with validation, correction window, scoped visibility and calculated effort.
**Independent test**: Member logs 90 min; task loggedMinutes = 90; invalid durations/dates/tasks refused; other users cannot edit.

### Tests (write first, must fail)

- [X] T055 [P] [US5] Unit tests in tests/ProjectTracker.Tests/Unit/TimeLogRulesTests.cs: duration bounds and future-date rule per `data-model.md` TimeLog.DurationMinutes and TimeLog.WorkDate (owner's time zone near midnight), 7-day window per TimeLog.CreatedAt, Admin override
- [X] T056 [P] [US5] Integration tests in tests/ProjectTracker.Tests/Integration/US5_TimeLogTests.cs covering spec US5 scenarios 1–6 plus `/api/time-logs` scoping and filters with totalMinutes, `/api/projects/{id}/time-summary` (TL sees own team rows only), audit entries on edit/delete, task and project loggedMinutes

### Implementation

- [X] T057 [P] [US5] Create TimeLog entity in src/ProjectTracker.Api/Domain/Entities/TimeLog.cs per `data-model.md` TimeLog.TaskId, TimeLog.UserId, TimeLog.WorkDate, TimeLog.DurationMinutes, TimeLog.Description, TimeLog.CreatedAt, TimeLog.IsDeleted; configure (index on TaskId, UserId, WorkDate) and add migration `AddTimeLogs`
- [X] T058 [US5] Implement TimeLogService and endpoints in src/ProjectTracker.Api/Features/TimeLogs/TimeLogService.cs and TimeLogEndpoints.cs: create (task access; rules per `data-model.md` TimeLog.DurationMinutes, TimeLog.WorkDate, TimeLog.Description), list per task (scope), `/api/time-logs` (own by default; userId/projectId limited to caller scope), put/delete (owner within window per TimeLog.CreatedAt or Admin; soft delete per TimeLog.IsDeleted; audit), project time-summary
- [X] T059 [US5] Add calculated logged effort per `data-model.md` WorkTask.LoggedMinutes to task responses (TaskService.cs), project detail loggedMinutes (ProjectService.cs) and team member workload (TeamService.cs) in src/ProjectTracker.Api/Features/
- [X] T060 [US5] Run `dotnet test`; US1–US5 green

---

## Phase 8: User Story 6 - Notifications and email (P2)

**Goal**: Notification center, reliable outbox email, due-date reminders, email category settings.
**Independent test**: Assign a task; assignee unread count 1, mark read → 0; assignment email delivered via outbox; failure retried.

### Tests (write first, must fail)

- [X] T061 [P] [US6] Integration tests in tests/ProjectTracker.Tests/Integration/US6_NotificationTests.cs covering spec US6 scenarios 1–6: one table-driven test per notification event (recipient set, actor excluded, actionRoute); list newest first with paging and unreadOnly; read one (404 for another user's), read-all; `OutboxDispatcher.ProcessOnceAsync` delivers TaskAssignment email with project/task/due date/link; failing sender → RetryCount increments, Status Failed after 5; business action still 2xx while sender fails (SC-007); reminder job twice in one day → one notification; disabling DueDateReminder stops those emails; disabling an essential category → 400; Admin audit-log list with filters

### Implementation

- [X] T062 [P] [US6] Create DueReminder entity per `data-model.md` DueReminder.TaskId and DueReminder.ReminderDate (composite key) in src/ProjectTracker.Api/Domain/Entities/DueReminder.cs and add migration `AddDueReminders`
- [X] T063 [US6] Implement notification queries and endpoints (list, unread-count, read, read-all; actionRoute from `data-model.md` Notification.RelatedEntityType) in src/ProjectTracker.Api/Features/Notifications/NotificationService.cs and NotificationEndpoints.cs
- [X] T064 [US6] Implement DueDateReminderJob in src/ProjectTracker.Api/Infrastructure/BackgroundJobs/DueDateReminderJob.cs: hourly, public `RunOnceAsync()`, open tasks due within 24 h → `TaskDueSoon`, overdue → `TaskOverdue`, idempotent via DueReminder insert, enqueue DueDateReminder email (research R9)
- [X] T065 [US6] Implement EmailSettingsService and audit-log query with `/api/admin/email-settings` and `/api/admin/audit-logs` (AdminOnly) in src/ProjectTracker.Api/Features/Admin/EmailSettingsService.cs, AuditService.cs and AdminEndpoints.cs; only non-essential categories accepted per `data-model.md` EmailSettings.DisabledCategories
- [X] T066 [US6] Ensure `ProjectStatusChanged` notifications for OnHold/Resolved/Closed in src/ProjectTracker.Api/Features/Projects/ProjectService.cs; run `dotnet test`; US1–US6 green

---

## Phase 9: User Story 7 - Manage my account and profile (P2)

**Goal**: Profile editing, password change/reset, email change, photo, lockout.
**Independent test**: Forgot-password responses identical for known/unknown emails; reset link single-use and expiring; profile edits limited to self.

### Tests (write first, must fail)

- [X] T067 [P] [US7] Integration tests in tests/ProjectTracker.Tests/Integration/US7_AccountTests.cs covering spec US7 scenarios 1–7: identical 202 for known/unknown emails; reset link expired after 60 min (stepping clock) and reused → 400; change-password wrong current → 400; lockout after 5 failures for 15 min; profile update rejects invalid time zone and role/status fields; email change applies only after confirm; photo: valid PNG accepted, renamed text file and >2 MB refused, photo visible only to users who can see the profile; deactivated user's existing token rejected; no reset token appears in captured logs

### Implementation

- [X] T068 [US7] Implement forgot-password (generic 202, rate limited, PasswordReset provider, enqueue PasswordReset email), reset-password, change-password (updates security stamp) and confirm-email (applies `data-model.md` AppUser.PendingEmail as new email/user name) in src/ProjectTracker.Api/Features/Auth/AuthService.cs and AuthEndpoints.cs
- [X] T069 [P] [US7] Implement PhotoStorage in src/ProjectTracker.Api/Infrastructure/Files/PhotoStorage.cs (JPEG/PNG/WebP signature check, ≤ 2 MB, server-generated name per `data-model.md` AppUser.PhotoFileName, App_Data/uploads/photos) (research R13)
- [X] T070 [US7] Implement ProfileService and endpoints in src/ProjectTracker.Api/Features/Users/ProfileService.cs and UserEndpoints.cs: get/put profile per `data-model.md` AppUser.FirstName, AppUser.LastName, AppUser.DisplayName, AppUser.PhoneNumber, AppUser.JobTitle, AppUser.TimeZone (IANA validation, research R15), AppUser.PreferredLanguage, AppUser.NotificationPreferences (non-essential categories only); email change request sets AppUser.PendingEmail and enqueues EmailChange email (409 if address in use); photo put/delete/get
- [X] T071 [US7] Run `dotnet test`; US1–US7 green

---

## Phase 10: User Story 8 - Role-aware dashboard (P3)

**Goal**: Scoped summary cards and chart-ready series with filters.
**Independent test**: With two seeded projects, Admin totals cover both, PM only theirs, Member personal; filters narrow all metrics consistently.

### Tests (write first, must fail)

- [X] T072 [P] [US8] Unit tests in tests/ProjectTracker.Tests/Unit/StatusGroupsTests.cs for the grouping in spec US8 scenario 6 (every TaskStatus maps to exactly one group; Blocked also reported separately) *(deleted with StatusGroups in T097)*
- [X] T073 [P] [US8] Integration tests in tests/ProjectTracker.Tests/Integration/US8_DashboardTests.cs covering spec US8 scenarios 1–6 with seeded data across two projects: summary per role (scope value), archived excluded, overdue and assignedToMe counts, each series endpoint's labels/values against manual counts, every filter (date range, project, team, assignee, status, priority), out-of-scope projectId filter yields empty results (no leak)

### Implementation

- [X] T074 [US8] Implement DashboardService in src/ProjectTracker.Api/Features/Dashboard/DashboardService.cs: scoped project/task/time-log queries from AccessService + filters, summary (projects and tasks by StatusGroups, overdue, assignedToMe, Member upcomingDeadlines and loggedMinutesInRange), and series: projects-by-status, tasks-by-status, tasks-by-priority, tasks-over-time (created/completed per day), workload, effort (estimated vs logged per project), overdue-by-project, time-summary — all aggregated in SQL (research R14) *(tasks-over-time removed in T094; scopes revised in T095; StatusGroups replaced in T097)*
- [X] T075 [US8] Map dashboard endpoints in src/ProjectTracker.Api/Features/Dashboard/DashboardEndpoints.cs per contracts/project-tracker-api.yaml (defaults: last 30 days); run `dotnet test`; all stories green

---

## Phase 11: Polish & Cross-Cutting Concerns

- [X] T076 [P] Write tests/ProjectTracker.Tests/Integration/SecurityTests.cs with the six README §13 security scenarios as explicit tests (SC-003)
- [X] T077 [P] Write tests/ProjectTracker.Tests/Integration/PerformanceTests.cs (`[Trait("Category","Performance")]`): seed 50 projects / 10,000 tasks / time logs, assert task list, notification list and time-log pages < 1 s and each dashboard endpoint < 2 s (SC-004, SC-005)
- [X] T078 [P] Add `WithName`/`WithSummary`/`WithTags` to every endpoint and a test in tests/ProjectTracker.Tests/Integration/InfrastructureTests.cs asserting `/openapi/v1.json` contains every path of contracts/project-tracker-api.yaml (expected path list kept in the test)
- [X] T079 [P] Review logging in src/ProjectTracker.Api/ (no request bodies, tokens, reset links or passwords logged; data changes logged with ids; trace id in Problem Details) (FR-034, Constitution V)
- [X] T080 [P] Write run instructions in docs/project-tracker.md (setup secrets, run, test, email file mode) linking specs/002-project-tracker-mvp/quickstart.md — leave README.md (the product spec) unchanged
- [X] T081 Amend the constitution with a PATCH clarifying "one app project + one test project" applies per product (plan Complexity Tracking) via `/speckit-constitution` in .specify/memory/constitution.md
- [X] T082 Run every scenario in specs/002-project-tracker-mvp/quickstart.md against a running instance; final `dotnet build ProjectTracker.slnx` (no warnings) and `dotnet test ProjectTracker.slnx` green

---

## Phase 12: Change request — remove time zone, public self-registration

- [X] T083 Update spec.md (clarification, US7 scenario 9, FR-004, FR-009), data-model.md (drop AppUser.TimeZone; TimeLog.WorkDate ≤ UTC today), research.md R15 and contracts/project-tracker-api.yaml (`/api/auth/register`, `/api/auth/activate`, RegisterRequest; no `timeZone`)
- [X] T084 [P] Tests first: tests/ProjectTracker.Tests/Integration/RegistrationTests.cs (register → activation email with `/activate` link → activate → sign in as Member; same 202 for existing email, fresh link for unactivated; validation and refused `role`; link expires after 72 h; pages served anonymously); US7_AccountTests profile refuses `timeZone`; Unit/TimeLogRulesTests UTC today; contract path list
- [X] T085 Remove AppUser.TimeZone from entity, configuration, DTOs, UserService, ProfileService and TimeLogRules/TimeLogService (UTC today); migration RemoveUserTimeZone
- [X] T086 Implement registration in src/ProjectTracker.Api/Features/Auth/AuthService.Registration.cs and AuthEndpoints.Recovery.cs (`/register`, `/activate`), shared UserService.ActivationLinkAsync, `activation` email template
- [X] T087 Add pages src/ProjectTracker.Api/wwwroot/register.html, activate.html, login.html served by Features/Pages/PageEndpoints.cs; update docs/project-tracker.md and quickstart.md

---

## Phase 13: Post-MVP changes (2026-12-06/07)

Paths are relative to `POC-backend/` and use the current four-project layout (plan.md "Project Structure").

- [X] T088 Update spec.md (Clarifications sessions 2026-12-06/07; US2/US3/US4/US6/US7/US8 scenarios; edge cases; FR-009, FR-014–FR-016, FR-019, FR-021, FR-022, FR-030, FR-035; new FR-039, FR-040; assumptions), data-model.md, plan.md, research.md (R13/R14/R16 revisions, new R18–R22), quickstart.md and checklists/requirements.md to match the implementation; contracts/project-tracker-api.yaml was updated with each change below
- [X] T089 [US2] [US3] Assignment rules: `MembershipService.EnsureMemberAsync` (joins an active user to the project in the caller's save, with notification, membership email and audit); Admin/PM may assign a task (create or `PATCH assignee`) or add a team member from outside the project, Team Leaders keep the project-member / own-team rules, in src/ProjectTracker.Application/Features/Projects/MembershipService.cs, Features/Tasks/TaskService.Workflow.cs, Features/Teams/TeamService.cs; tests `Manager_AssignsUserOutsideProject_WhoJoinsTheProject` (Tasks/US3_TaskTests.cs), `TeamMembers_FromOutsideProject_JoinIt_WhenAddedByManager`, `TeamLeader_CannotAddUserOutsideProject` (Projects/US2_TeamTests.cs) (research R22)
- [X] T090 [US2] `GET /api/users/assignable` (Admin or ProjectManager role; active non-Admin users with role, `AssignableUser`) in src/ProjectTracker.Application/Features/Users/UserService.cs, DTOs/UserDtos.cs and src/ProjectTracker.Api/Endpoints/Users/UserEndpoints.cs; test `AssignableUsers_AreActiveNonAdmins_ForAdminsAndManagersOnly` (FR-040)
- [X] T091 [US2] Team leader: any active user with the TeamLeader role; one outside the project joins it and the team in the same request (`TeamService.ValidateLeaderAsync`); test `TeamLeader_MustBeActiveWithTeamLeaderRole_AndJoinsProjectIfOutside`
- [X] T092 [US6] Real-time notifications: `NotificationHub` (`/hubs/notifications`, `INotificationClient.NotificationReceived`) and `RealtimeNotificationInterceptor` *(renamed `RealtimeInterceptor` in T099)* (push after a successful save) in src/ProjectTracker.Infrastructure/Realtime/, SignalR registration with string enums in Infrastructure/DependencyInjection.cs, `MapHub` in src/ProjectTracker.Api/Extensions/EndpointRouteBuilderExtensions.cs; comment notifications also go to the task team's leader and the commenter's team leaders (Features/Tasks/CommentService.cs); tests in tests/ProjectTracker.IntegrationTests/Notifications/RealtimeNotificationTests.cs (FR-039, research R18)
- [X] T093 [US6] Hub authentication for the browser: `HubCookieAuthentication` (bearer `OnMessageReceived`; access-token cookie on `/hubs` paths only, no Authorization header, allowed Origin) wired in Infrastructure/Identity/IdentitySetup.cs; `Realtime:AccessTokenCookie` / `Realtime:AllowedOrigins` in appsettings*.json; hub `CloseOnAuthenticationExpiration`; test `SessionCookie_AuthenticatesHub_OnlyFromTheWebAppOrigin_AndOnlyOnHubPaths` (research R19)
- [X] T094 [US8] Remove `/api/dashboard/tasks-over-time` (DashboardService, DashboardEndpoints, contract, US8/Infrastructure/Performance tests)
- [X] T095 [US8] Dashboard scopes: PM also sees own tasks/time in other projects; every role's project scope includes projects with an assigned task; `upcomingDeadlines` and `loggedMinutesInRange` are the caller's own for every role (Features/Dashboard/DashboardService.cs); test `ProjectManager_AlsoSeesOwnTasks_InOtherProjects` (research R14)
- [X] T096 [US2] Team membership: one non-archived team per user per project (leaders included, 409 naming the other team); removing a team member is Admin/PM only, also removes them from the project via `MembershipService.LeaveProjectAsync` (open-task 409 with `openTasks` extension unless `openTasks=unassign`; the project's PM only leaves the team) in Features/Teams/TeamService.cs, Features/Projects/MembershipService.cs, Endpoints/Teams/TeamEndpoints.cs; tests `RemovingTeamMember_AlsoRemovesThemFromTheProject`, `RemovingTeamMember_WithOpenTasks_Conflicts_UnlessUnassign`, `RemovingTheProjectManager_FromATeam_KeepsThemInTheProject`, `User_CanBeOnOnlyOneTeamPerProject_ButOnTeamsOfDifferentProjects`, `TeamLeader_CannotLeadATeam_WhileOnAnotherTeamOfTheProject` (research R22)
- [X] T097 [US3] [US8] Five task statuses `New=0, ToDo=1, Active=2, Resolved=5, Closed=6` (src/ProjectTracker.Domain/Enums/Enums.cs), new transitions, `TaskWorkflow.Ordered`, reopen clears ResolvedAt (Domain/Specifications/TaskWorkflow.cs); delete StatusGroups and tests/ProjectTracker.UnitTests/Domain/StatusGroupsTests.cs; `TaskCounts`/`TaskCountsCard` with `toDo`, no `blocked`; `tasks-by-status` one bar per status; data migration `20261207120000_UnifyTaskStatuses`; tests updated in UnitTests/Domain/TaskWorkflowTests.cs and US3/US4/US6/US8 integration tests (research R21)
- [X] T098 [US7] Profile photo rules in src/ProjectTracker.Application/Abstractions/FileStorage/PhotoRules.cs (extension .png/.jpg/.jpeg/.webp any case, signature must match, ≤ 2 MB, non-empty), `IPhotoStorage.SaveAsync` takes the declared type, ProfileService and `PUT /api/users/me/photo` pass the client file name; tests `Photo_AllowedExtension_WithMatchingContent_IsAccepted`, `Photo_DisallowedExtension_OrMismatchedContent_IsRefused` (Authentication/US7_AccountTests.cs) (research R20)
- [X] T099 [US4] Live comments: `NotificationHub.WatchTask`/`UnwatchTask` (access-checked, group `task:{id}`), `INotificationClient.CommentsChanged(taskId)`, `RealtimeInterceptor` (renamed from RealtimeNotificationInterceptor) pushes after comment add/edit/delete; tests in tests/ProjectTracker.IntegrationTests/Notifications/RealtimeCommentTests.cs (FR-041, research R18)

---

## Phase 14: Post-MVP changes (2026-12-08/09)

Paths are relative to `POC-backend/`. Recorded from the implemented code (spec.md Clarifications,
session 2026-12-08/09).

- [X] T100 [US3] Task dates not in the past: `TaskService.ValidateFieldsAsync(..., existing)` refuses a start or due date before UTC today when set on create or changed on edit, keeps unchanged past dates (src/ProjectTracker.Application/Features/Tasks/TaskService.cs); test `Update_RefusesChangingDatesToThePast_ButKeepsUnchangedPastDates` (Tasks/US3_TaskTests.cs) (FR-045, research R23)
- [X] T101 [P] `UserSummary` gains `firstName`, `lastName`, `hasPhoto` (Features/Users/DTOs/UserDtos.cs) and every projection that builds one (TeamService, TimeLogService time summary, UserService assignable list); contract `UserSummary` updated (research R24)
- [X] T102 [US7] Two-step password change: entity `PasswordChangeCode` (src/ProjectTracker.Domain/Entities/PasswordChangeCode.cs), configuration and migration `AddPasswordChangeCodes`, `IAppDbContext.PasswordChangeCodes`; `AuthService.RequestPasswordChangeCodeAsync` / `ChangePasswordAsync` (Features/Authentication/AuthService.Password.cs) with `PasswordChangeCodeRequest`/`PasswordChangeCodeResponse`/`ChangePasswordRequest.Code`; endpoints `POST /api/auth/change-password/code` (202) and `POST /api/auth/change-password`, both rate limited (src/ProjectTracker.Api/Endpoints/Auth/AuthEndpoints.Password.cs); essential `EmailCategory.PasswordChangeCode` with secret payload and `password-change-code` template; `PasswordChangeCodeCleanupJob`; user delete removes codes; tests `ChangePassword_RequiresCorrectCurrentPassword_AndEmailedCode`, `ChangePasswordCode_ExpiresAfter5Minutes_AndCleanupJobDeletesIt`, `ChangePasswordCode_IsSingleUse_ReplacedByNewRequest_AndLockedAfter5WrongGuesses` (Authentication/US7_AccountTests.cs) (FR-043, research R25)
- [X] T103 [US4] [US6] Comment mentions: `CommentMentions` (Features/Tasks/CommentMentions.cs), `CommentService` notifies visible mentioned users with `NotificationType.TaskMentioned`, drops them from `TaskCommented`, and on edit notifies only newly mentioned users; test `Mentions_NotifyMentionedProjectMembersOnce_AndIgnoreOutsiders` (Notifications/US6_NotificationTests.cs) (FR-042, research R26)
- [X] T104 [US6] [US7] Localization: `AppLanguages` (Domain/Common), `AppUser.FirstNameAr/LastNameAr/ArabicName`, `Notification.Data`, `EmailOutboxMessage.Language`, migration `AddLocalization`; `IRequestLanguage` + `HttpRequestLanguage`; language remembered at registration, sign-in and `PUT /api/users/me/language` (`ProfileService.SetLanguageAsync`); profile accepts Arabic names and validates `preferredLanguage`; `EmailOutbox` language choice and `LocalizedValues`; templates moved to `Email/Templates/en|ar/` inside `_layout.html` with `EmailTexts`; `INotificationPublisher` `data` argument and `NotificationData` keys used by every notifying service; tests in Notifications/LocalizationTests.cs (`Profile_SavesArabicNames_AndSiteLanguage`, `SigningIn_RemembersTheSiteLanguage`, `AssignmentEmail_IsWrittenInTheAssigneesLanguage_WithTheirArabicName`, `ForgotPassword_UsesTheLanguageTheSiteIsShownIn`, `Notifications_CarryTheValuesNeededToTranslateThem`) (FR-044, research R27)
- [X] T105 Update spec.md, data-model.md, research.md (R23–R27), plan.md and quickstart.md to match; contracts/project-tracker-api.yaml was updated with each change above

---

## Dependencies & Execution Order

```text
Setup (T001–T004) → Foundational (T005–T020)
  → US1 (T021–T031) → US2 (T032–T037) → US3 (T038–T049)
       ├→ US4 (T050–T054)
       ├→ US5 (T055–T060)
       ├→ US6 (T061–T066)
       └→ US7 (T067–T071)  [US7 depends only on Foundational + US1; can start after US1]
  → US8 (T072–T075) [needs US3 + US5 data]
  → Polish (T076–T082) → Change request (T083–T087) → Post-MVP changes (T088–T099)
```

- US1 → US2 → US3 are sequential: teams need projects, tasks need teams/members.
- After US3, US4, US5 and US6 are independent of each other (US6 tests reference events from all features, so run its event test rows only for features already built).
- US7 can run in parallel with US2–US6 after US1.
- Migrations must be generated in phase order to keep a linear migration history.
- Within a story: tests → entities/migration → domain rules → services → endpoints → test run.

## Parallel Opportunities

- Foundational: T005, T006, T007 together; then T010, T012, T013, T015 together; T020 after T019.
- US1: T021 ‖ T022 ‖ T023 ‖ T025.
- US3: T038 ‖ T039 ‖ T040 ‖ T041 ‖ T043.
- After US3: separate developers can take US4, US5, US6 and US7 simultaneously (different feature folders; coordinate migrations).
- Polish: T076–T080 together.

## Implementation Strategy

1. **MVP**: Phases 1–3 (Foundation + US1) — Admin onboarding and projects, demoable alone.
2. **Core tracker**: add US2 and US3 (all P1) — teams and tasks end to end; validate with quickstart rows 1–9.
3. **P2 increments**: US4, US5, US6, US7 in any order, full suite green after each.
4. **P3**: US8 dashboard.
5. **Polish**: security, performance, OpenAPI alignment, docs, constitution patch, quickstart run.
