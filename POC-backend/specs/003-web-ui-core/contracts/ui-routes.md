# UI Route Contract: Project Tracker Web UI — Core Slice

The web app's public surface consists of its addresses (bookmarks, deep links, and the links the
service puts in emails) and the BFF endpoints in [bff.md](./bff.md). Routes not listed here MUST
return the not-found page.

Legend: **Access** — `public` (no session needed), `app` (signed-in shell; anonymous visitors
are redirected to `/sign-in?next=…`). **Story** — spec user story.

## Public routes (`(public)` group, no app shell)

| Route | Query | Access | Story | Service calls | Notes |
|---|---|---|---|---|---|
| `/sign-in` | `next`, `reason` | public | US1 | BFF `POST /bff/auth/login` | A signed-in visitor goes to `/dashboard`. `reason` shows a banner: session ended, account activated, or password reset |
| `/register` | — | public | US6 | `POST /api/auth/register` | Same confirmation whatever the outcome |
| `/activate` | `email`, `token` | public | US6 | `POST /api/auth/activate` | Used by both activation and invitation emails. On success: `/sign-in?reason=activated` |
| `/forgot-password` | — | public | US6 | `POST /api/auth/forgot-password` | Same confirmation for any email; 429 handled |
| `/reset-password` | `email`, `token` | public | US6 | `POST /api/auth/reset-password` | On success: `/sign-in?reason=password-reset` |
| `/confirm-email` | `userId`, `email`, `token` | public | — | `POST /api/auth/confirm-email` | Minimal: success or invalid-link message, then a link to sign in |

Missing `email` or `token` on `/activate`, `/reset-password` or `/confirm-email` shows the
invalid-link state without calling the service.

## App routes (`(app)` group, signed-in shell)

| Route | Query (see data-model §6) | Story | Main service calls | Visible actions (data-model §3) |
|---|---|---|---|---|
| `/` | — | — | — | Redirects to `/dashboard` |
| `/dashboard` | filters | US7 | `/api/dashboard/summary` + the chart endpoints for the caller's scope: `projects-by-status`, `tasks-by-status`, `tasks-by-priority`, `workload`, `effort`, `overdue-by-project` (managers) or `tasks-by-status`, `tasks-by-priority`, `time-summary` (Member). No `tasks-over-time` (removed 2026-12-07) | Card click-through to task lists |
| `/projects` | `search`, `status`, `page` | US2 | `GET /api/projects` | "New project" (Admin) |
| `/projects/new` | — | US2 | `GET /api/users?role=ProjectManager&isActive=true`, `POST /api/projects` | Admin only; others see the permission message |
| `/projects/[projectId]` | `tab` = `overview` \| `tasks` \| `teams` \| `time`, plus task filters | US2, US3, US5, US8 | `GET /api/projects/{id}`, `/members`, `/teams`, `/tasks`, `/time-summary`; `POST /api/projects/{id}/teams` | Change status, archive, new task; "New team" (Admin, PM) |
| `/projects/[projectId]/tasks/new` | — | US3 | `/members`, `/teams`, `GET /api/users/assignable` (Admin/PM), `POST /api/projects/{id}/tasks` | Admin, PM, TL only |
| `/tasks/[taskId]` | — | US3, US4, US5 | `GET /api/tasks/{id}`, `/history`, `/comments`, `/time-logs`, plus the project's `/members` and `/teams`, and `GET /api/users/assignable` (Admin/PM) | Status, assign, self-assign, edit, archive, comment, log time |
| `/teams/[teamId]` | — | US8 (added 2026-12-07) | `GET /api/teams/{id}`, `GET /api/projects/{id}` and `/members`, `GET /api/users/assignable` (Admin/PM), `PUT /api/teams/{id}`, `POST /api/teams/{id}/archive`, `POST /api/teams/{id}/members`, `DELETE /api/teams/{id}/members/{userId}[?openTasks=unassign]` | Edit and archive (Admin, PM); add member (Admin, PM, the team's leader); remove member (Admin, PM; also removes them from the project; a 409 lists their open tasks and offers to unassign). Archived teams are read-only. A team the viewer cannot see shows not-found with a link back to Projects |
| `/tasks/[taskId]/edit` | — | US3 | `GET /api/tasks/{id}`, `PUT /api/tasks/{id}` | Admin, PM, TL of the task's team |
| `/my/tasks` | `includeDone`, `page` | US4 | `GET /api/tasks/mine` | Open a task |
| `/my/available` | `page` | US4 | `GET /api/tasks/available`, `POST /api/tasks/{id}/self-assign` | "Take task" |
| `/my/time` | `from`, `to`, `page` | US5 | `GET /api/time-logs`, `PUT/DELETE /api/time-logs/{id}` | Edit or delete own entries within 7 days |
| `/admin/users` | `search`, `role`, `status`, `page` | Admin (added after the core slice) | `GET/POST /api/users`, `PUT/DELETE /api/users/{id}`, `PATCH /api/users/{id}/status`, `POST /api/users/{id}/invitation` | Invite, edit and change role, deactivate/reactivate; delete only a pending, unused invitation. Non-Admins get the permission message and no nav entry |
| `/profile` | — | Any signed-in user (added after the core slice); linked from the account menu | `GET /api/auth/me`, `PUT /api/users/me/profile`, `POST /api/users/me/email`, `PUT/DELETE /api/users/me/photo`, `GET /api/users/{id}/photo`, `POST /api/auth/change-password/code`, `POST /api/auth/change-password` | Edit names (incl. optional Arabic first/last name), job title, phone, preferred language (saving a different one also switches the site) and optional-email preferences; upload/remove photo (`.png`, `.jpg`, `.jpeg`, `.webp` ≤ 2 MB; the picker offers only those as a hint, every file is uploaded and the service's 400 reason is shown; multipart through the BFF); request an email change (confirmed from the link); change password in two steps (passwords → emailed 6-digit code, 5-minute countdown, resend, cancel), then sign in again with it so this device stays signed in |

**App shell (every app route)**: the top bar holds the notification bell (US9): `GET
/api/notifications/unread-count` (also polled every 5 minutes), `GET /api/notifications?page=1&pageSize=10`
while the panel is open, `PATCH /api/notifications/{id}/read`, `PATCH /api/notifications/read-all`,
and the real-time socket `/bff/hubs/notifications` ([bff.md](./bff.md)). Selecting a notification
opens its `actionRoute`.

## Legacy and template addresses

| Address | Behaviour |
|---|---|
| `/auth/sign-in` (template) | Permanent redirect to `/sign-in` |
| `/admin/*` other than `/admin/users`, `/rtl/*` (template demos) | Not found (deleted). Arabic is served on the normal routes, not under `/rtl` |

## Email link mapping (service `Email:AppBaseUrl` + route)

| Email | Link the service builds | Served by |
|---|---|---|
| Activation (self-registration) | `activate?email=…&token=…` | `/activate` |
| Invitation (Admin-created user) | `activate?email=…&token=…` | `/activate` |
| Password reset | `reset-password?email=…&token=…` | `/reset-password` |
| Email change confirmation | `confirm-email?userId=…&email=…&token=…` | `/confirm-email` |
| Task assigned / reassigned / due reminder | `tasks/{id}` | `/tasks/[taskId]` |
| Project membership | `projects/{id}` | `/projects/[projectId]` |

## Page-state contract (every app route)

Every data-loading region renders exactly one of:

| State | What is shown |
|---|---|
| loading | A skeleton |
| empty | A message saying what is missing and what to do next |
| error | A message with a Retry action |
| not-found | A friendly page linking back to the list |
| content | The data |

Lists render through the shared `DataTable` and, when paged, `Pagination` (10 rows per page;
research R18); wide tables scroll horizontally on small screens.

An unexpected render error in a route is caught by the route group's error boundary
(`(app)/error.tsx`, inside the shell, or `(public)/error.tsx`): "Something went wrong", "Try
again" and "Go to the dashboard". Errors in the root layout fall back to `global-error.tsx`
(fixed bilingual text). Raw error text is never shown (research R20).

Every form shows:
- field errors beside the field;
- form-level errors at the top;
- a disabled submit button while sending;
- a success toast or a redirect.

## Language contract (spec FR-033–FR-038)

- **Addresses**: every route above serves both languages at the **same address**. There is no
  `/ar` or `/en` prefix, and no redirect is ever made for language.
- **Language choice**: the language comes from the `pt_locale` cookie, then
  `Accept-Language`, then `en` (data-model §10). The page is rendered with
  `<html lang="ar" dir="rtl">` or `<html lang="en" dir="ltr">`.
- **Switcher**: a language switcher is present on every route: in the public layout and in the
  app top bar. Switching keeps the current address, query and unsaved form input.
- **Email links**: the links in emails open in the visitor's chosen or browser language, because
  addresses carry no language.
