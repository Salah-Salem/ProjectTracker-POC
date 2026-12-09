# Data Model: Project Tracker MVP

Conventions (see research R7): instants are `DateTime` UTC; calendar dates are `DateOnly`;
effort is integer minutes; `Version` is an integer optimistic-concurrency token incremented on
every update; "archived"/"deleted" records are soft-deleted and kept for history. Foreign keys
use `Restrict` delete (no cascades on historical data). All string comparisons for keys/emails
are case-insensitive (stored normalized upper-case alongside the display value).

## Enums

| Enum | Values |
|------|--------|
| SystemRole | Admin, ProjectManager, TeamLeader, Member |
| ProjectStatus | New, Active, OnHold, Resolved, Closed, Archived |
| Priority | Low, Medium, High, Critical |
| TaskStatus (C# `WorkTaskStatus`) | New = 0, ToDo = 1, Active = 2, Resolved = 5, Closed = 6 — stored as integers; 3, 4, 7 (retired InReview, Blocked, Reopened) are never reused; the old InProgress (2) is now Active (migration `UnifyTaskStatuses`, research R21) |
| NotificationType | TaskAssigned, TaskReassigned, TaskUnassigned, TaskSelfAssigned, TaskStatusChanged, TaskDueDateChanged, TaskCommented, ProjectMemberAdded, ProjectMemberRemoved, TeamMemberAdded, TeamMemberRemoved, ProjectStatusChanged, TaskDueSoon, TaskOverdue, ProjectManagerAssigned, TaskMentioned *(2026-12-09)* |
| EmailCategory | Invitation, PasswordReset, EmailChange, TaskAssignment, TaskReassignment, PasswordChangeCode *(essential, always on; PasswordChangeCode appended last so stored numbers do not move)*; DueDateReminder, ProjectMembership *(non-essential, toggleable)* |
| AppLanguages (constants, not an enum) | `en` (default), `ar`; `Normalize` accepts `ar-EG`, `EN`…; `FromAcceptLanguage` picks the best supported language of an `Accept-Language` header |
| EmailStatus | Pending, Sent, Failed |

## Entities

### AppUser (extends Identity user)
| Field | Type | Rules |
|-------|------|-------|
| Id | string (Identity) | PK |
| Email / UserName | string | Unique (normalized); ≤ 256 |
| FirstName, LastName | string | Required; 1–100 |
| FirstNameAr, LastNameAr | string? | Optional Arabic name, ≤ 100 each (2026-12-09). `ArabicName` (not stored) = "FirstNameAr LastNameAr", or null without FirstNameAr; used in Arabic emails and notification data (`actor.ar`) |
| DisplayName | string | Required; 1–100 |
| PhoneNumber | string? | ≤ 30 |
| JobTitle | string? | ≤ 100 |
| PreferredLanguage | string? | `en` or `ar` (normalized from tags such as `ar-EG`), ≤ 10. Set at registration and sign-in from the request's `Accept-Language`, by `PUT /api/users/me/language` and by the profile form; picks the language of emails sent to the user while they are away (FR-044) |
| PhotoFileName | string? | Server-generated `{userId}.{ext}`; never client name. Upload rules (`PhotoRules`, research R20): client file name ends in .png/.jpg/.jpeg/.webp (any case), content signature is PNG/JPEG/WebP and matches that extension, non-empty, ≤ 2 MB |
| Role | SystemRole | Exactly one (also stored as Identity role for policies) |
| IsActive | bool | Inactive users cannot authenticate (FR-005) |
| PendingEmail | string? | Set during email change until confirmed (Story 7 #6) |
| NotificationPreferences | owned JSON | Per non-essential EmailCategory: on/off |
| CreatedAt, UpdatedAt | DateTime | System-set |
| Lockout fields | Identity | 5 failures → 15 min lockout (FR-006) |

Invariant: at least one user with Role=Admin and IsActive=true must exist (FR-003).

### Project
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| Key | string | 2–10 chars, `^[A-Z][A-Z0-9]*$` after upper-casing; unique (FR-010) |
| Name | string | Required; 1–150 |
| Description | string? | ≤ 4000 |
| Status | ProjectStatus | Default New |
| Priority | Priority | Default Medium |
| StartDate | DateOnly? | |
| TargetEndDate | DateOnly? | ≥ StartDate when both set |
| CompletedAt | DateTime? | Set when status → Closed; cleared on re-activate |
| ProjectManagerId | string? | FK AppUser with Role=ProjectManager (or Admin); required to be Active |
| CreatedById | string | FK AppUser (Admin) |
| NextTaskNumber | int | Starts at 1; used for task keys (R8) |
| IsArchived | bool | Archived ⇒ read-only, excluded from dashboards |
| CreatedAt, UpdatedAt | DateTime | |
| Version | int | Concurrency token |

**Project status transitions** (`ProjectWorkflow`):

```text
New ──► Active ──► OnHold ──► Active
 │        │  ▲                    
 │        ▼  │                    
 └──► OnHold Resolved ──► Closed ──► Active (Admin only, reopen)
          Active ──► Closed (only if no open tasks, or Admin override=true)
any ──► Archived (Admin only, via archive endpoint; terminal)
```
- → Active requires an active ProjectManagerId (FR-011).
- → Closed requires zero open tasks ({New, ToDo, Active}) unless
  Admin passes `override=true` (FR-011). Resolved → Closed follows the same check.
- Project Managers may perform every transition except → Archived and Admin-only reopen.

### ProjectMember
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| ProjectId, UserId | FK | Unique (ProjectId, UserId) (FR-015) |
| AddedById | string | FK AppUser |
| JoinedAt | DateTime | |
| IsActive | bool | Removal sets false (history kept, FR-016); re-adding re-activates |

The Project Manager is implicitly a member (row created when assigned).

Besides `POST /members`, an Admin or the project's PM can make an active user a member implicitly
(research R22): assigning them a task, adding them to a team, or making them team leader creates
(or re-activates) the row in the same save, with the usual `ProjectMemberAdded` notification,
ProjectMembership email and `project.member_added` audit entry.

### Team
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| ProjectId | FK | Required; one project (FR-014) |
| Name | string | 1–100; unique per project among non-archived teams |
| Description | string? | ≤ 1000 |
| TeamLeaderId | string? | Active user with SystemRole=TeamLeader; joins the project if not yet a member (set only by Admin/PM) and becomes a TeamMember automatically; subject to the one-team-per-project rule |
| IsArchived | bool | |
| CreatedAt, UpdatedAt | DateTime | |
| Version | int | Concurrency token |

### TeamMember
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TeamId, UserId | FK | Unique (TeamId, UserId); user must be active ProjectMember (an Admin/PM adding an outsider makes them one in the same save; a Team Leader may add existing members only) |
| AddedById | string | |
| JoinedAt | DateTime | |
| IsActive | bool | Removed from project ⇒ deactivated in all its teams |

- One team per project: a user may have at most one active TeamMember row in a non-archived team
  of a given project (enforced in `TeamService`, 409 naming the other team; applies to leaders
  too). Teams in different projects are independent.
- Removing a team member (Admin or the project's PM only) also removes the user from the project
  via the same path as project-member removal (open-task 409 with an `openTasks` extension listing
  `{id, key, title}`, unless `openTasks=unassign`); if the user is the project's PM, only the
  TeamMember row is deactivated.

### WorkTask (named to avoid clash with `System.Threading.Tasks.Task`)
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| ProjectId | FK | Required (FR-017) |
| TeamId | FK? | Team must belong to ProjectId |
| Number | int | From Project.NextTaskNumber |
| Key | string | `{ProjectKey}-{Number}`; unique |
| Title | string | Required; 1–200 |
| Description | string? | ≤ 10000 |
| Status | TaskStatus | Default New |
| Priority | Priority | Default Medium |
| AssigneeId | string? | Active ProjectMember (FR-019) |
| ReporterId | string | Creator |
| StartDate, DueDate | DateOnly? | DueDate ≥ StartDate when both set; a value set on create or changed on edit must be ≥ UTC today, an unchanged past value is kept (FR-045) |
| EstimatedMinutes | int? | 0–1,000,000 |
| LoggedMinutes | — | Not stored; `SUM(TimeLog.DurationMinutes)` (FR-027) |
| Labels | string list (JSON) | ≤ 10 labels, each 1–30 chars |
| AllowSelfAssignment | bool | Default false |
| ResolvedAt | DateTime? | Set on → Resolved; kept in history on reopen |
| IsArchived | bool | Archived tasks hidden from lists/dashboards |
| CreatedAt, UpdatedAt | DateTime | |
| Version | int | Concurrency token |

Indexes: (ProjectId, Status), AssigneeId, DueDate, CreatedAt, Key (unique).

**Task status transitions** (`TaskWorkflow`, FR-021):

| From | Allowed to |
|------|------------|
| New | ToDo, Active |
| ToDo | Active |
| Active | ToDo, Resolved |
| Resolved | Closed, Active (reopen) |
| Closed | Active (reopen) |

- Override: Admin or the project's Project Manager may set Closed from any status
  (`override=true`), recorded in history with the note "override".
- Members may change status only on tasks assigned to them, and only along the table.
- → Resolved sets ResolvedAt; reopening (Resolved/Closed → an open status) clears ResolvedAt (old
  value remains in history).
- "Open" statuses = {New, ToDo, Active}.
- Workflow order (`TaskWorkflow.Ordered`) = New, ToDo, Active, Resolved, Closed; every count and
  chart lists statuses in this order. There is no status grouping (the former `StatusGroups` was
  removed on 2026-12-07).
- Legacy data (research R21): migration `20261207120000_UnifyTaskStatuses` (data only) maps 3, 4, 7
  → 2 (Active) in `Tasks.Status` and `TaskStatusHistory.OldStatus/NewStatus`, then deletes history
  rows that became Active → Active; its Down is a no-op.

### TaskStatusHistory
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TaskId | FK | |
| OldStatus | TaskStatus? | Null for creation entry |
| NewStatus | TaskStatus | |
| ChangedById | string | |
| ChangedAt | DateTime | |
| Note | string? | ≤ 500 |

### TaskAssignmentHistory
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TaskId | FK | |
| OldAssigneeId, NewAssigneeId | string? | |
| ChangedById | string | |
| ChangedAt | DateTime | |
| Kind | enum | Assigned, Reassigned, Unassigned, SelfAssigned |

### TaskComment
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TaskId | FK | |
| AuthorId | string | |
| Content | string | 1–5000; plain text where mentions are `@[Display Name](userId)` (`CommentMentions`, FR-042) |
| CreatedAt, UpdatedAt | DateTime | Author may edit/delete while `now − CreatedAt ≤ 15 min` (FR-025) |
| IsDeleted | bool | Soft delete; `DeletedById` records moderator/author |

### TimeLog
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TaskId | FK | Caller must be able to access the task (FR-026) |
| UserId | string | Owner |
| WorkDate | DateOnly | ≤ "today" (UTC calendar date) |
| DurationMinutes | int | 1–1,440 |
| Description | string? | ≤ 1000 |
| CreatedAt, UpdatedAt | DateTime | Owner may edit/delete while `now − CreatedAt ≤ 7 days`; Admin any time (FR-028) |
| IsDeleted | bool | Soft delete; edits/deletes audited |

### Notification
| Field | Type | Rules |
|-------|------|-------|
| Id | long | PK |
| RecipientId | string | Never the actor (FR-030) |
| Type | NotificationType | |
| Title | string | ≤ 200; English copy |
| Message | string | ≤ 1000; English copy; never contains tokens (FR-034) |
| Data | string? (JSON object of strings) | ≤ 2000 (2026-12-09). Values for rendering in the reader's language (`NotificationData` keys): `taskKey`, `taskTitle`, `projectKey`, `projectName`, `teamName`, `actor` (+ `actor.ar`), `snippet`, `from`/`to` (status enum names or ISO dates), `dueDate` (ISO). Longest values are shortened to fit; null on older rows |
| RelatedEntityType | string | `Project` or `Task` |
| RelatedEntityId | int | |
| CreatedAt | DateTime | Index (RecipientId, ReadAt, CreatedAt) |
| ReadAt | DateTime? | Null = unread |

Real-time delivery (FR-039, research R18): `RealtimeInterceptor` (EF Core
`SaveChangesInterceptor`) captures Notification rows in state Added before a save and, only after
the save succeeds, sends each one as a `NotificationResponse` to SignalR user `RecipientId` via
`NotificationHub.NotificationReceived`; a failed save discards them and a failed push is only
logged. No schema change. The same interceptor sends `CommentsChanged(taskId)` to the hub group
`task:{id}` after any TaskComment of that task is added, edited or soft-deleted (FR-041).

### DueReminder
| Field | Type | Rules |
|-------|------|-------|
| TaskId | FK | PK part |
| ReminderDate | DateOnly | PK part — one reminder per task per UTC day (R9) |

### EmailOutboxMessage
| Field | Type | Rules |
|-------|------|-------|
| Id | long | PK |
| Category | EmailCategory | |
| Recipient | string | |
| TemplateKey | string | Template `Email/Templates/{language}/{key}.html` (`en/` or `ar/`; subject, preheader and button label in HTML comments), wrapped in the shared `_layout.html` (right-to-left for Arabic) |
| Language | string | `en` / `ar`, ≤ 10, default `en` (2026-12-09). Recipient acting or anonymous request → site language; otherwise recipient's PreferredLanguage (FR-044) |
| Payload | string (JSON) | Template data; values may have an Arabic variant `key.ar`. Secret links/codes only for Invitation, PasswordReset, EmailChange and PasswordChangeCode, and cleared once sent |
| Status | EmailStatus | Pending → Sent / Failed |
| RetryCount | int | Max 5; backoff 10 s × 2^n |
| NextAttemptAt | DateTime | |
| LastError | string? | ≤ 2000, no secrets |
| CreatedAt, ProcessedAt | DateTime / DateTime? | |

### PasswordChangeCode (2026-12-09)
| Field | Type | Rules |
|-------|------|-------|
| Id | long | PK |
| UserId | string | Owner; deleted with the user |
| CodeHash | string | Identity password hash of the 6-digit code; the code itself is never stored or logged |
| FailedAttempts | int | Code stops working at 5 (`MaxAttempts`) |
| CreatedAt, ExpiresAt | DateTime | `ExpiresAt = CreatedAt + 5 min` (`Lifespan`) |
| UsedAt | DateTime? | Set when the password change succeeds (single use) |

A new request deletes the user's earlier codes. `PasswordChangeCodeCleanupJob` deletes expired,
used or locked rows every minute (FR-043). Migration `20261208194233_AddPasswordChangeCodes`.

### EmailSettings (single row)
| Field | Type | Rules |
|-------|------|-------|
| DisabledCategories | EmailCategory list (JSON) | Only non-essential categories allowed (FR-033) |

### AuditLog
| Field | Type | Rules |
|-------|------|-------|
| Id | long | PK |
| ActorId | string | |
| Action | string | e.g. `user.created`, `user.role_changed`, `project.status_changed`, `project.member_removed`, `timelog.updated` |
| EntityType, EntityId | string | |
| OldValues, NewValues | string? (JSON) | Never passwords/tokens |
| CreatedAt | DateTime | Index |

## Relationships

- Project 1—* Team, ProjectMember, WorkTask; Team 1—* TeamMember.
- WorkTask *—1 Project, *—0..1 Team, *—0..1 Assignee (AppUser), *—1 Reporter.
- WorkTask 1—* TaskStatusHistory, TaskAssignmentHistory, TaskComment, TimeLog, DueReminder.
- AppUser 1—* ProjectMember, TeamMember, TimeLog, Notification.

## Derived rules used by the access service (FR-008)

| Caller | Sees project | Manages project/members/teams | Creates/edits tasks | Assigns to | Changes status |
|--------|--------------|-------------------------------|---------------------|-----------|----------------|
| Admin | All | All | All | Any active user (non-members join the project) | Any (+override) |
| ProjectManager | Assigned projects (as PM) + projects where member | Own (PM) projects only | Own projects | Any active user (non-members join the project) | Own projects (+override) |
| TeamLeader | Member projects | Add existing project members to own team (no removal) | Tasks in own team (create with TeamId = own team) | Active members of the task's team | Tasks in own team |
| Member | Member projects (all tasks, FR-024) | — | — | Self only (self-assign) | Own assigned tasks |

The assignee/team-member picker (`GET /api/users/assignable`, Admin or ProjectManager role) lists
active non-Admin users with their role; the server-side assignment check itself only requires an
active user.

A user's system role caps what project membership grants: e.g. a user with SystemRole=Member
never gets manager rights even if listed as a team member of many teams.
