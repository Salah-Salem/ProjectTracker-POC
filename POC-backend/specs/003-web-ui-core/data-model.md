# Data Model (client side): Project Tracker Web UI — Core Slice

The web app stores **no business data**. Every entity is the spec 002 resource, typed from
`specs/002-project-tracker-mvp/contracts/project-tracker-api.yaml` (generated into
`POC-frontend/src/lib/api/schema.d.ts`). This document defines the client-side state, derived
rules and validation that the UI owns.

## 1. Session (BFF cookies; never readable by scripts)

| Cookie | Holds | Lifetime | Flags |
|---|---|---|---|
| `pt_at` | service access token | `expiresIn` − 30 s (≈ 14.5 min) | HttpOnly, SameSite=Lax, Path=/, Secure (non-dev) |
| `pt_rt` | service refresh token | 7 days (service `Auth:RefreshTokenDays`) | same |
| `pt_locale` | selected language: `ar` or `en` (not a secret) | 1 year | SameSite=Lax, Path=/, **not** HttpOnly (set by the switcher) |

State transitions:

```text
Anonymous ──login ok──► Active(pt_at, pt_rt)
Active ──pt_at expired / 401──► Refreshing ──ok──► Active (both cookies re-issued)
                                           └─fail─► Ended (cookies cleared, X-Session-Ended)
Active ──logout──► Anonymous (service logout + cookies cleared)
Ended ──login ok──► Active (return to `next`)
```

`proxy.ts` treats "has `pt_rt`" as possibly signed in (an optimistic check). It never treats it
as authorized.

The notification WebSocket (research R19) is authenticated by the same `pt_at` cookie. Before
every connect and reconnect the client calls `POST /bff/auth/session`, which checks `pt_at`
against the service and refreshes it when it is missing or rejected (contracts/bff.md); a
session-ended answer stops reconnecting and follows the Ended transition above.

## 2. Current user (`/api/auth/me`, query key `['me']`)

`id`, `displayName`, `email`, `role` (Admin | ProjectManager | TeamLeader | Member). It is loaded
once by the app shell and refetched on window focus. It is cleared on sign-out and when a session
ends.

## 3. Capability rules (`src/lib/permissions.ts`, UI hints only)

Inputs:
- `me` (id, role)
- the project (`projectManager.id`, `status`, `isArchived`)
- the project's teams (`id`, `teamLeader.id`)
- the task (`teamId`, `assignee.id`, `status`)

| Capability | Rule |
|---|---|
| `isProjectPm` | `project.projectManager?.id === me.id` |
| `managesProject` | Admin or isProjectPm |
| `leadsTeam(teamId)` | some team with `id === teamId` has `teamLeader?.id === me.id` |
| `canCreateProject` | `role === Admin` |
| `canManageUsers` | `role === Admin` (`/admin/users`) |
| `canChangeProjectStatus` | managesProject and not archived |
| `allowedProjectTargets` | from the `PROJECT_TRANSITIONS` table (§4); Admin-only targets filtered for PMs; Admins also get `Closed` with override when Closed is a target |
| `canArchiveProject` | `role === Admin` and not archived |
| `canCreateTask(project)` | managesProject, or the user leads ≥ 1 team in the project; not archived |
| `canEditTask(task)` | managesProject, or `leadsTeam(task.teamId)`; task and project not archived |
| `canArchiveTask(task)` | same as `canEditTask` |
| `canChangeStatus(task)` | `canEditTask(task)` or (`task.assignee?.id === me.id`, task and project not archived) |
| `allowedTaskTargets(task)` | `TASK_TRANSITIONS[task.status]`, plus `Closed` (override) if managesProject, the task is not Closed and Closed is not already a normal target |
| `canAssign(task)` | managesProject, or TL when `leadsTeam(task.teamId)`; task and project not archived |
| `assigneeOptions(task)` | Admin/PM: every active non-Admin user from `GET /api/users/assignable` (project members until it loads); someone outside the project is added to it by the service. TL: non-Admin members whose `teams` include `task.teamId`. Admins are never offered |
| `canSelfAssign(task)` | `task.allowSelfAssignment`, no assignee, status open (New, ToDo, Active), not archived |
| `canManageTeams(project)` | managesProject and project not archived (create, edit, archive teams) |
| `canManageTeamMembers(team)` | (managesProject or `team.teamLeader.id === me.id`); project and team not archived (add members) |
| `canRemoveTeamMembers(team)` | managesProject; project and team not archived (removal also removes the person from the project) |
| `teamMemberCandidates(team)` | Same sources as `assigneeOptions` (Admin/PM: assignable users; TL: project members), minus Admins and anyone already on this or another team of the project (one team per project) |
| Team leader options (team form) | Assignable users (project members until loaded) with role TeamLeader and not on another team of the project |
| `canComment` | any user who can see the task |
| `canEditComment(c)` | `c.canEdit` (computed by the service, 15-minute window) |
| `canDeleteComment(c)` | `c.canEdit` or Admin or isProjectPm |
| `canEditTimeLog(log)` | (`log.user.id === me.id` and `now − createdAt ≤ 7 days`, per `TimeLogRules.CorrectionWindow`) or Admin |
| `canSeeTimeSummary(project)` | Admin, isProjectPm, or the user leads ≥ 1 team in the project |

Every rule only hides actions. A service refusal (403/404/409) is always shown (FR-028).

## 4. Workflow tables (mirrored from the service's `TaskWorkflow`)

**Task** (`TASK_TRANSITIONS`; five statuses since 2026-12-07, in workflow order
`TASK_STATUSES = New, ToDo, Active, Resolved, Closed`; the former InProgress, InReview, Blocked and
Reopened were mapped to Active by the service):

| From | To |
|---|---|
| New | ToDo, Active |
| ToDo | Active |
| Active | ToDo, Resolved |
| Resolved | Closed, Active (reopen) |
| Closed | Active (reopen) |

Open statuses (`isOpenTaskStatus`): New, ToDo, Active.

Override: Admin or the project's PM may choose Closed from any status other than Closed (in
practice New, ToDo or Active; Resolved → Closed is a normal move). It is offered as
"Closed (override)", the request is sent with `override: true`, and the UI asks for confirmation
first.

**Project** (`PROJECT_TRANSITIONS`):

| From | To | Notes |
|---|---|---|
| New | Active, OnHold | Active requires a manager |
| Active | OnHold, Resolved, Closed | Closed needs no open tasks or an Admin override |
| OnHold | Active | |
| Resolved | Closed | same rule as Active → Closed |
| Closed | Active | Admin only (reopen) |

Archive is a separate action: Admin only, final.

**Status look** (`src/lib/status-theme.ts`, research R21): statuses are no longer grouped; each is
shown on its own, in workflow order. One table gives every status a colour (light / dark) and an
icon, used by `StatusBadge`, `StatusDistribution` and the status charts:

| Task status | Light | Dark | Icon |
|---|---|---|---|
| New | `#6a4ce2` violet | `#9887ef` | new |
| ToDo ("To do") | `#f47230` orange | `#e76624` | empty circle |
| Active | `#257de0` blue | `#338ced` | autorenew |
| Resolved | `#008a17` green | `#0aac23` | check circle |
| Closed | `#d6457f` magenta | `#e24d8b` | lock |

Project statuses reuse the task look for New, Active, Resolved and Closed; OnHold is amber
(`#b07800` / `#d28e05`, pause icon) and Archived gray (`#6b7280` / `#9ca3af`, inventory icon). The
root layout emits them as CSS variables (`--status-task-<status>`, `--status-project-<status>`)
for `:root` and `html.dark`.

Badges always show the icon and the translated name as well as colour; the name uses the normal
text colour, never the status colour (FR-031, FR-046).

## 5. Forms and validation (zod schemas; the service remains authoritative)

| Form | Fields and client rules |
|---|---|
| Sign in | email (required, email format), password (required) |
| Register | firstName, lastName (1–100), email (email, ≤ 256) |
| Set password (activate / reset) | email and token (from the URL; must be present, else show "invalid link"), newPassword (≥ 8, upper, lower, digit, symbol), confirm (must match) |
| Forgot password | email |
| New project | key `^[A-Za-z][A-Za-z0-9]{1,9}$`, name 1–150, description ≤ 4000, priority (default Medium), startDate, targetEndDate (≥ startDate when both are set), projectManagerId (required; options from `/api/users?role=ProjectManager&isActive=true`, Admin only) |
| Project status | status (from allowed targets; the current status is pre-selected as "<Status> (current)" and Save is disabled until it changes), override (Admin, only when the target is Closed), version (hidden) |
| New / edit task | title 1–200, description ≤ 10000, teamId, priority, assigneeId (create only), startDate and dueDate (each ≥ UTC today when set on create or changed on edit — `taskSchemaFor(original)`, `validation.datePast`; dueDate ≥ startDate), estimate as h+m converted to 0–1,000,000 minutes, labels (≤ 10, each 1–30 characters), allowSelfAssignment, version (edit) |
| Task status | status (allowed targets; the current status is pre-selected as "<Status> (current)" and Save is disabled until it changes), note ≤ 500, override (implied for an out-of-table Closed), version |
| Assignee | assigneeId or null (unassign), version |
| Comment | content 1–5000. The editor (`MentionTextarea`) shows `@Name`; on submit `toStoredContent` turns each picked, still-intact `@Name` into `@[Name](userId)`; `parseMentions` renders saved mentions as chips (`src/lib/mentions.ts`). Suggestions: the project's active members + manager, minus the caller, best match first, at most 6 |
| Profile details | firstName, lastName, displayName (1–100), firstNameAr, lastNameAr (optional, ≤ 100, `dir="rtl"`), jobTitle, phoneNumber, preferredLanguage (`en`/`ar`). Each profile section sends the full `PUT /api/users/me/profile` body from the current user (`profileBody`) with only its own part changed |
| Change password | step 1: currentPassword, newPassword (password rules), confirm (must match) → `POST /api/auth/change-password/code`; step 2: code (6 digits) → `POST /api/auth/change-password`, then BFF sign-in with the new password. Errors: `currentPassword` (wrong current password), `code` (wrong/expired) |
| Time log | workDate (required, ≤ UTC today), duration h (0–24) + m (0–59) giving 1–1440 minutes, description ≤ 1000 |
| Team (create / edit) | name 1–100, description ≤ 1000 (character counter), teamLeaderId (optional; options per §3 "Team leader options"), version (edit) |
| Add team member | userId (required; options from `teamMemberCandidates`) |
| Remove team member | confirmation only; after a 409 with `openTasks`, the confirm repeats the request with `?openTasks=unassign` |
| Profile photo | one file, not checked by the app (FR-047): every chosen file is uploaded and the service's 400 reason (`errors.file`: extension, content type or size) is shown. The picker's `accept` (.png/.jpg/.jpeg/.webp + MIME types) is only a hint |

Validation messages: schemas emit **message keys** (namespace `validation`, for example
`validation.required` or `validation.maxLength {max}`), never text. `Field` translates them in the
current language (research R15).

Problem Details mapping:
- `errors.<camelCaseField>[]` is shown on the matching form field: as the known translated
  hint `errors.field.<field>.<hint>` when one exists, otherwise `errors.field.invalid`. In
  English only, the service text may be shown as well (FR-038).
- Unmatched keys and `detail` are shown in the form-level alert.

**Status codes:**

| Status | Behaviour |
|---|---|
| 401 + `X-Session-Ended` | Session-ended flow (§1) |
| 403 | Inline "You don't have permission to do that" |
| 404 on a page load | Not-found page |
| 404 on an action | Toast, then refetch |
| 409 | Conflict banner that keeps the input and offers "Load latest". For workflow 409s, `detail` is shown. A 409 from a member removal may carry the RFC 9457 extension `openTasks: [{ id, key, title }]` (`ApiError.openTasks`); the dialog lists those tasks and offers "Unassign tasks and remove" |
| 429 | "Too many attempts, try again later" |
| 5xx / network error | Error state with Retry; actions say "Nothing was saved" |

## 6. URL state (bookmarkable filters, FR-013)

| Page | searchParams |
|---|---|
| `/projects` | `search`, `status`, `page` |
| `/projects/[id]` | `tab` = (absent: overview) \| `tasks` \| `teams` \| `time` (time only when permitted) |
| `/projects/[id]` (Tasks tab) | `tab=tasks`, `teamId`, `assigneeId` (id, `me` or `none`), `status` (repeatable), `priority` (repeatable), `dueFrom`, `dueTo`, `search`, `sort`, `page` |
| `/teams/[teamId]` | — |
| `/my/tasks` | `includeDone`, `page` |
| `/my/available` | `page` |
| `/my/time` | `from`, `to` (default: last 30 days), `page` |
| `/dashboard` | `from`, `to`, `projectId`, `teamId`, `assigneeId`, `status`, `priority` |
| `/sign-in` | `next` (sanitised: must start with a single `/`), `reason` (`session-ended`, `activated`, `password-reset`) |

Paged lists request **10 rows per page** (`PROJECT_PAGE_SIZE`, `TASK_PAGE_SIZE`, `MY_PAGE_SIZE`,
`TIME_PAGE_SIZE`, `USER_PAGE_SIZE`) and render through the shared `DataTable` and `Pagination`
(research R18).

## 7. Cache map (TanStack Query keys and invalidation)

| Key | Source |
|---|---|
| `['me']` | GET /api/auth/me |
| `['projects', filters]` | GET /api/projects |
| `['project', id]` | GET /api/projects/{id} |
| `['project', id, 'members']` / `'teams'` / `'time-summary'` | the matching GETs |
| `['tasks', projectId, filters]` | GET /api/projects/{id}/tasks |
| `['task', id]`, `['task', id, 'history' / 'comments' / 'time-logs']` | the matching GETs |
| `['tasks', 'mine', p]`, `['tasks', 'available', p]` | GET /api/tasks/mine, /available |
| `['time-logs', filters]` | GET /api/time-logs |
| `['dashboard', endpoint, filters]` | GET /api/dashboard/* (`summary` and the chart endpoints `projects-by-status`, `tasks-by-status`, `tasks-by-priority`, `workload`, `effort`, `overdue-by-project`, `time-summary`) |
| `['team', id]` | GET /api/teams/{id} |
| `['users', filters]`, `['users', 'assignable']` | GET /api/users, GET /api/users/assignable (Admin/PM only) |
| `['user-photo', id]` | GET /api/users/{id}/photo |
| `['notifications', filters]`, `['notifications', 'unread-count']` | GET /api/notifications, /unread-count |

| Mutation | Invalidates |
|---|---|
| create project | `['projects']` |
| project status / archive | `['project', id]`, `['projects']`, `['dashboard']` |
| create / edit / archive task | `['tasks', projectId]`, `['task', id]`, `['project', projectId]`, `['project', projectId, 'members']` (an outside assignee joins the project), `['dashboard']` |
| create / edit / archive team, add / remove member | `['project', projectId, 'teams']`, `['project', projectId, 'members']`, `['project', projectId]`, `['team', id]`, `['dashboard']` |
| mark notification(s) read | `['notifications']` |
| real-time notification received | `['notifications']`, plus the related `['task', id]` (and its comments for a comment; `['tasks']` and `['dashboard']` for assignment changes) or `['project', id]` and `['projects']` |
| status / assignee / self-assign | `['task', id]` (+ history), `['tasks']`, `['dashboard']` |
| comment add / edit / delete | `['task', id, 'comments']` |
| time log add / edit / delete | `['task', id]`, `['task', id, 'time-logs']`, `['time-logs']`, `['project', projectId]`, `['dashboard']` |

## 8. Display helpers

| Helper | Behaviour |
|---|---|
| `formatMinutes` | 90 → "1 h 30 m" (en) / "1 س 30 د" (ar); 0 → "0 m" / "0 د". Unit words come from messages; digits are Western in both |
| `formatDate(YYYY-MM-DD)` | Calendar date, never shifted by time zone |
| `formatInstant(ISO Z)` | Local date and time in the selected language (`en` / `ar-u-nu-latn`) |
| `utcToday()` | Today's date in UTC, as `YYYY-MM-DD` |
| `initials(user)` | First letters of firstName + lastName; else the first letters of the display name's first two words (`UserAvatar`) |
| `parseDuration(h, m)` | Converts to whole minutes, or reports an error |

## 9. Client UI state (Zustand, research R14)

**Ownership rule**: no server data and no URL state is kept in Zustand.

| Store | State | Persisted | Actions |
|---|---|---|---|
| `ui` | `theme`: `light` | `dark` | `system` (default `system`); `sidebarCollapsed`: boolean (default `false`); `mobileNavOpen`: boolean | `theme` and `sidebarCollapsed` in `localStorage` key `pt-ui` (version 1) | `setTheme`, `toggleSidebar`, `setMobileNav`, `setLocale(ar|en)`: writes `pt_locale`, sets `<html lang dir>`, calls `router.refresh()` |
| `toast` | `items[]`: `{ id, kind: success|error|info, messageKey, values?, timeoutMs }` | no | `push`, `dismiss`; auto-dismiss after 5 s (errors stay until dismissed) |
| `session` | `status`: `active` | `ending` | `ended` | no | `markEnding()`: returns `true` only on the first call, so only one redirect happens; `reset()` |

Toasts store **message keys**, not text, so a language switch re-renders them in the new
language.

**Rehydration guard** (`ui`): the persisted slice is read back by `StoreProvider` after mount
(`skipHydration`). Until that has happened, writes to `pt-ui` are ignored, so an early `set()`
(for example the mobile navigation closing itself on mount) cannot overwrite the saved theme and
sidebar state with the defaults.

## 10. Language (research R15, R16)

| Item | Rule |
|---|---|
| Supported locales | `en` (default, `ltr`), `ar` (`rtl`) |
| Resolution order | `pt_locale` cookie → first supported language in `Accept-Language` → `en` |
| Direction | `dir = locale === 'ar' ? 'rtl' : 'ltr'` on `<html>`, rendered by the server |
| Format locale | `en` → `en`; `ar` → `ar-u-nu-latn` (Western digits) |
| Catalogues | `messages/en.json` (source of truth) and `messages/ar.json`: same keys, same ICU arguments, no empty values |
| Never translated | User-entered text, project, team and user names, labels, task keys, email addresses |
| Translated enums | `enums.role.*`, `enums.projectStatus.*`, `enums.taskStatus.*` (New, ToDo "To do", Active, Resolved, Closed), `enums.priority.*`, `enums.historyKind.*`, `enums.dashboardScope.*` |
| Notification text | Built in the site's language by `useNotificationText` (src/features/notifications/text.ts) from `notifications.types.{type}.title/message` and the notification's `data` (`key.ar` variants in Arabic, statuses via `enums`, dates formatted). Without `data` (older rows) or for an unknown type, the stored English title/message are shown as sent |
| Language sent to the service | The BFF sets `Accept-Language` to the site's language (`pt_locale` cookie, else the browser's) on every forwarded request and on sign-in; a signed-in language switch also calls `PUT /api/users/me/language` (best effort) |
