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
| `leadsTeam(teamId)` | some team with `id === teamId` has `teamLeader?.id === me.id` |
| `canCreateProject` | `role === Admin` |
| `canChangeProjectStatus` | (Admin or isProjectPm) and not archived |
| `allowedProjectTargets` | from the `PROJECT_TRANSITIONS` table (§4); Admin-only targets filtered for PMs |
| `canArchiveProject` | `role === Admin` and not archived |
| `canCreateTask(project)` | Admin, or isProjectPm, or the user leads ≥ 1 team in the project; not archived |
| `canEditTask(task)` | Admin, or isProjectPm, or `leadsTeam(task.teamId)`; task and project not archived |
| `canArchiveTask(task)` | same as `canEditTask` |
| `canChangeStatus(task)` | `canEditTask(task)` or `task.assignee?.id === me.id` |
| `allowedTaskTargets(task)` | `TASK_TRANSITIONS[task.status]`, plus `Closed` (override) if Admin or isProjectPm |
| `canAssign(task)` | Admin or isProjectPm (any active member); TL only when `leadsTeam(task.teamId)` |
| `assigneeOptions(task)` | Admin/PM: all project members. TL: members whose `teams` include `task.teamId` |
| `canSelfAssign(task)` | `task.allowSelfAssignment` and no assignee and status not Resolved/Closed |
| `canComment` | any user who can see the task |
| `canEditComment(c)` | `c.canEdit` (computed by the service, 15-minute window) |
| `canDeleteComment(c)` | `c.canEdit` or Admin or isProjectPm |
| `canEditTimeLog(log)` | (`log.user.id === me.id` and `now − createdAt ≤ 7 days`, per `TimeLogRules.CorrectionWindow`) or Admin |
| `canSeeTimeSummary(project)` | Admin, isProjectPm, or the user leads ≥ 1 team in the project |

Every rule only hides actions. A service refusal (403/404/409) is always shown (FR-028).

## 4. Workflow tables (mirrored from spec 002 data-model.md)

**Task** (`TASK_TRANSITIONS`):

| From | To |
|---|---|
| New | ToDo, InProgress, Blocked |
| ToDo | InProgress, Blocked |
| InProgress | ToDo, InReview, Blocked, Resolved |
| InReview | InProgress, Blocked, Resolved |
| Blocked | ToDo, InProgress |
| Resolved | Closed, Reopened |
| Closed | Reopened |
| Reopened | ToDo, InProgress, Blocked, Resolved |

Override: Admin or the project's PM may choose Closed from any status. The request is sent with
`override: true`, and the UI asks for confirmation first.

**Project** (`PROJECT_TRANSITIONS`):

| From | To | Notes |
|---|---|---|
| New | Active, OnHold | Active requires a manager |
| Active | OnHold, Resolved, Closed | Closed needs no open tasks or an Admin override |
| OnHold | Active | |
| Resolved | Closed | same rule as Active → Closed |
| Closed | Active | Admin only (reopen) |

Archive is a separate action: Admin only, final.

**Status display groups** (dashboard and badges):
- New = New + ToDo
- Active = InProgress + InReview + Blocked, with Blocked also shown on its own
- Resolved
- Closed

Badges always show text as well as colour (FR-031).

## 5. Forms and validation (zod schemas; the service remains authoritative)

| Form | Fields and client rules |
|---|---|
| Sign in | email (required, email format), password (required) |
| Register | firstName, lastName (1–100), email (email, ≤ 256) |
| Set password (activate / reset) | email and token (from the URL; must be present, else show "invalid link"), newPassword (≥ 8, upper, lower, digit, symbol), confirm (must match) |
| Forgot password | email |
| New project | key `^[A-Za-z][A-Za-z0-9]{1,9}$`, name 1–150, description ≤ 4000, priority (default Medium), startDate, targetEndDate (≥ startDate when both are set), projectManagerId (required; options from `/api/users?role=ProjectManager&isActive=true`, Admin only) |
| Project status | status (from allowed targets), override (Admin, only when the target is Closed), version (hidden) |
| New / edit task | title 1–200, description ≤ 10000, teamId, priority, assigneeId (create only), startDate, dueDate (≥ startDate), estimate as h+m converted to 0–1,000,000 minutes, labels (≤ 10, each 1–30 characters), allowSelfAssignment, version (edit) |
| Task status | status (allowed targets), note ≤ 500, override (implied for an out-of-table Closed), version |
| Assignee | assigneeId or null (unassign), version |
| Comment | content 1–5000 |
| Time log | workDate (required, ≤ UTC today), duration h (0–24) + m (0–59) giving 1–1440 minutes, description ≤ 1000 |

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
| 409 | Conflict banner that keeps the input and offers "Load latest". For workflow 409s, `detail` is shown |
| 429 | "Too many attempts, try again later" |
| 5xx / network error | Error state with Retry; actions say "Nothing was saved" |

## 6. URL state (bookmarkable filters, FR-013)

| Page | searchParams |
|---|---|
| `/projects` | `search`, `status`, `page` |
| `/projects/[id]` (Tasks tab) | `tab=tasks`, `teamId`, `assigneeId` (id, `me` or `none`), `status` (repeatable), `priority` (repeatable), `dueFrom`, `dueTo`, `search`, `sort`, `page` |
| `/my/tasks` | `includeDone`, `page` |
| `/my/available` | `page` |
| `/my/time` | `from`, `to` (default: last 30 days), `page` |
| `/dashboard` | `from`, `to`, `projectId`, `teamId`, `assigneeId`, `status`, `priority` |
| `/sign-in` | `next` (sanitised: must start with a single `/`), `reason` (`session-ended`, `activated`, `password-reset`) |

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
| `['dashboard', endpoint, filters]` | GET /api/dashboard/* |

| Mutation | Invalidates |
|---|---|
| create project | `['projects']` |
| project status / archive | `['project', id]`, `['projects']`, `['dashboard']` |
| create / edit / archive task | `['tasks', projectId]`, `['task', id]`, `['project', projectId]`, `['dashboard']` |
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

## 10. Language (research R15, R16)

| Item | Rule |
|---|---|
| Supported locales | `en` (default, `ltr`), `ar` (`rtl`) |
| Resolution order | `pt_locale` cookie → first supported language in `Accept-Language` → `en` |
| Direction | `dir = locale === 'ar' ? 'rtl' : 'ltr'` on `<html>`, rendered by the server |
| Format locale | `en` → `en`; `ar` → `ar-u-nu-latn` (Western digits) |
| Catalogues | `messages/en.json` (source of truth) and `messages/ar.json`: same keys, same ICU arguments, no empty values |
| Never translated | User-entered text, project, team and user names, labels, task keys, email addresses |
| Translated enums | `enums.role.*`, `enums.projectStatus.*`, `enums.taskStatus.*`, `enums.priority.*`, `enums.historyKind.*`, `enums.dashboardScope.*` |
