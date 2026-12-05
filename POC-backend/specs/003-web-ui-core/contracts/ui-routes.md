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
| `/dashboard` | filters | US7 | `/api/dashboard/*` (summary + 7 chart endpoints) | Card click-through to task lists |
| `/projects` | `search`, `status`, `page` | US2 | `GET /api/projects` | "New project" (Admin) |
| `/projects/new` | — | US2 | `GET /api/users?role=ProjectManager&isActive=true`, `POST /api/projects` | Admin only; others see the permission message |
| `/projects/[projectId]` | `tab` = `overview` \| `tasks` \| `time`, plus task filters | US2, US3, US5 | `GET /api/projects/{id}`, `/members`, `/teams`, `/tasks`, `/time-summary` | Change status, archive, new task |
| `/projects/[projectId]/tasks/new` | — | US3 | `/members`, `/teams`, `POST /api/projects/{id}/tasks` | Admin, PM, TL only |
| `/tasks/[taskId]` | — | US3, US4, US5 | `GET /api/tasks/{id}`, `/history`, `/comments`, `/time-logs`, plus the project's `/members` and `/teams` | Status, assign, self-assign, edit, archive, comment, log time |
| `/tasks/[taskId]/edit` | — | US3 | `GET /api/tasks/{id}`, `PUT /api/tasks/{id}` | Admin, PM, TL of the task's team |
| `/my/tasks` | `includeDone`, `page` | US4 | `GET /api/tasks/mine` | Open a task |
| `/my/available` | `page` | US4 | `GET /api/tasks/available`, `POST /api/tasks/{id}/self-assign` | "Take task" |
| `/my/time` | `from`, `to`, `page` | US5 | `GET /api/time-logs`, `PUT/DELETE /api/time-logs/{id}` | Edit or delete own entries within 7 days |
| `/admin/users` | `search`, `role`, `status`, `page` | Admin (added after the core slice) | `GET/POST /api/users`, `PUT/DELETE /api/users/{id}`, `PATCH /api/users/{id}/status`, `POST /api/users/{id}/invitation` | Invite, edit and change role, deactivate/reactivate; delete only a pending, unused invitation. Non-Admins get the permission message and no nav entry |
| `/profile` | — | Any signed-in user (added after the core slice); linked from the account menu | `GET /api/auth/me`, `PUT /api/users/me/profile`, `POST /api/users/me/email`, `PUT/DELETE /api/users/me/photo`, `GET /api/users/{id}/photo`, `POST /api/auth/change-password` | Edit names, job title, phone, preferred language and optional-email preferences; upload/remove photo (JPEG/PNG/WebP ≤ 2 MB, multipart through the BFF); request an email change (confirmed from the link); change password, then sign in again with it so this device stays signed in |

## Legacy and template addresses

| Address | Behaviour |
|---|---|
| `/auth/sign-in` (template) | Permanent redirect to `/sign-in` |
| `/admin/*`, `/rtl/*` (template demos) | Not found (deleted). Arabic is served on the normal routes, not under `/rtl` |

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
