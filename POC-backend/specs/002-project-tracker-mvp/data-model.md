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
| TaskStatus | New, ToDo, InProgress, InReview, Blocked, Resolved, Closed, Reopened |
| NotificationType | TaskAssigned, TaskReassigned, TaskUnassigned, TaskSelfAssigned, TaskStatusChanged, TaskDueDateChanged, TaskCommented, ProjectMemberAdded, ProjectMemberRemoved, TeamMemberAdded, TeamMemberRemoved, ProjectStatusChanged, TaskDueSoon, TaskOverdue, ProjectManagerAssigned |
| EmailCategory | Invitation, PasswordReset, EmailChange, TaskAssignment, TaskReassignment *(essential, always on)*; DueDateReminder, ProjectMembership *(non-essential, toggleable)* |
| EmailStatus | Pending, Sent, Failed |

## Entities

### AppUser (extends Identity user)
| Field | Type | Rules |
|-------|------|-------|
| Id | string (Identity) | PK |
| Email / UserName | string | Unique (normalized); ≤ 256 |
| FirstName, LastName | string | Required; 1–100 |
| DisplayName | string | Required; 1–100 |
| PhoneNumber | string? | ≤ 30 |
| JobTitle | string? | ≤ 100 |
| PreferredLanguage | string? | BCP-47 tag, ≤ 10 |
| PhotoFileName | string? | Server-generated; never client name |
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
- → Closed requires zero tasks in {New, ToDo, InProgress, InReview, Blocked, Reopened} unless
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

### Team
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| ProjectId | FK | Required; one project (FR-014) |
| Name | string | 1–100; unique per project among non-archived teams |
| Description | string? | ≤ 1000 |
| TeamLeaderId | string? | User with SystemRole=TeamLeader who is an active member of the project; becomes a TeamMember automatically |
| IsArchived | bool | |
| CreatedAt, UpdatedAt | DateTime | |
| Version | int | Concurrency token |

### TeamMember
| Field | Type | Rules |
|-------|------|-------|
| Id | int | PK |
| TeamId, UserId | FK | Unique (TeamId, UserId); user must be active ProjectMember |
| AddedById | string | |
| JoinedAt | DateTime | |
| IsActive | bool | Removed from project ⇒ deactivated in all its teams |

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
| StartDate, DueDate | DateOnly? | DueDate ≥ StartDate when both set |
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
| New | ToDo, InProgress, Blocked |
| ToDo | InProgress, Blocked |
| InProgress | ToDo, InReview, Blocked, Resolved |
| InReview | InProgress, Blocked, Resolved |
| Blocked | ToDo, InProgress |
| Resolved | Closed, Reopened |
| Closed | Reopened |
| Reopened | ToDo, InProgress, Blocked, Resolved |

- Override: Admin or the project's Project Manager may set Closed from any status
  (`override=true`), recorded in history with the note "override".
- Members may change status only on tasks assigned to them, and only along the table.
- → Resolved sets ResolvedAt; → Reopened clears ResolvedAt (old value remains in history).
- "Open" statuses = {New, ToDo, InProgress, InReview, Blocked, Reopened}.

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
| Content | string | 1–5000 |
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
| Title | string | ≤ 200 |
| Message | string | ≤ 1000; never contains tokens (FR-034) |
| RelatedEntityType | string | `Project` or `Task` |
| RelatedEntityId | int | |
| CreatedAt | DateTime | Index (RecipientId, ReadAt, CreatedAt) |
| ReadAt | DateTime? | Null = unread |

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
| TemplateKey | string | |
| Payload | string (JSON) | Template data; reset/invite links only for those categories |
| Status | EmailStatus | Pending → Sent / Failed |
| RetryCount | int | Max 5; backoff 10 s × 2^n |
| NextAttemptAt | DateTime | |
| LastError | string? | ≤ 2000, no secrets |
| CreatedAt, ProcessedAt | DateTime / DateTime? | |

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
| Admin | All | All | All | Any active project member | Any (+override) |
| ProjectManager | Assigned projects (as PM) + projects where member | Own (PM) projects only | Own projects | Any active member of own project | Own projects (+override) |
| TeamLeader | Member projects | Own team membership only | Tasks in own team (create with TeamId = own team) | Active members of own team | Tasks in own team |
| Member | Member projects (all tasks, FR-024) | — | — | Self only (self-assign) | Own assigned tasks |

A user's system role caps what project membership grants: e.g. a user with SystemRole=Member
never gets manager rights even if listed as a team member of many teams.
