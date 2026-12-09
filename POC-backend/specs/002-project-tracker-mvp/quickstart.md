# Quickstart: Project Tracker MVP

Validation guide for the finished feature. Endpoint shapes: [contracts/project-tracker-api.yaml](./contracts/project-tracker-api.yaml);
field rules and workflows: [data-model.md](./data-model.md).

## Prerequisites
- .NET SDK 11.0.100+ (`dotnet --list-sdks`)
- Local EF tool: `dotnet tool restore` (installs `dotnet-ef` 11.0.0 from `.config/dotnet-tools.json`)

## Configure the initial Admin (never commit these)
```powershell
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminEmail" "admin@example.test"
dotnet user-secrets --project src/ProjectTracker.Api set "Seed:AdminPassword" "<a strong password>"
```
Email defaults to `Email:Mode=File`: messages are written as `.eml` files to
`src/ProjectTracker.Api/App_Data/mail/` (open them to follow invitation/reset links).

## Build, test, run
```powershell
dotnet build ProjectTracker.slnx
dotnet test ProjectTracker.slnx          # all unit, integration and architecture tests green
dotnet run --project src/ProjectTracker.Api --urls http://localhost:5090
```
On first run the database `App_Data/projecttracker.db` is created by migrations and the Admin is seeded.

## End-to-end scenarios (map to spec stories)

Use any HTTP client (e.g., `curl.exe`, VS Code REST Client). Sign-in returns `accessToken`;
send it as `Authorization: Bearer <token>`.

| # | Story | Steps | Expected |
|---|-------|-------|----------|
| 1 | US1 | `POST /api/auth/login` as Admin | 200 with tokens |
| 2 | US1 | `POST /api/users` (role ProjectManager), then open the invitation `.eml` and `POST /api/auth/accept-invitation` | 201; 204; PM can now log in |
| 3 | US1 | `POST /api/projects` key `WEB` with that PM; repeat with key `web` | 201 status New; 409 duplicate key |
| 4 | US1 | As PM, `POST /api/projects` | 403 |
| 5 | US2 | As Admin create 3 Members + 1 TeamLeader; as PM `POST /api/projects/{id}/members` for each; `POST /api/projects/{id}/teams` with the leader | 201s; team lists the leader as member |
| 6 | US2 | As the TeamLeader add a non-member to their team; as PM add an outside active user to the team; add that user to a second team of WEB | 409; 201 and the user is now a project member; 409 (one team per project) |
| 6a | US2 | `GET /api/users/assignable` as PM, then as Member | 200 active non-Admin users with roles; 403 |
| 6b | US2 | As PM `DELETE /api/teams/{teamId}/members/{userId}` for a user with an open task; repeat with `?openTasks=unassign`; try the delete as the TeamLeader | 409 with `openTasks` listing the task; 204 and the user is gone from `GET /api/projects/{id}/members`; 403 |
| 7 | US3 | As PM `POST /api/projects/{id}/tasks` with an assignee | 201 key `WEB-1`; assignee has 1 unread notification; assignment `.eml` appears within ~10 s |
| 8 | US3 | `PATCH /api/tasks/{id}/status` New→Active→Resolved→Closed; then Closed→Active (reopen); then `GET /history` | Each 200; history shows 4 transitions; `resolvedAt` cleared after reopen |
| 8a | US3 | As PM assign a task to an active user outside the project | 200; user appears in project members with a `ProjectMemberAdded` notification |
| 8b | US3 | `POST /api/projects/{id}/tasks` with `dueDate` yesterday; then `PUT` an existing task whose due date has passed, changing only the title | 400 on `dueDate`; 200 |
| 9 | US3 | As TeamLeader assign a task to a user outside their team | 403 |
| 10 | US4 | Create a task with `allowSelfAssignment=true`; as Member `POST /api/tasks/{id}/self-assign`; repeat as another Member | 200; 409 |
| 11 | US4 | As a Member of another project `GET /api/tasks/{id}` | 404 |
| 12 | US5 | As Member `POST /api/tasks/{id}/time-logs` 90 min today; then 0 min; then tomorrow | 201 and task `loggedMinutes` = 90; 400; 400 |
| 13 | US6 | As assignee `GET /api/notifications/unread-count`, then `PATCH /api/notifications/read-all` | count ≥ 1, then 0 |
| 13c | US4 | As a member, comment on a task mentioning a project member (`@[Ann Lee](<annId>)`) and an outsider; then edit it to mention another member | Ann gets one `TaskMentioned` notification (not `TaskCommented`); the outsider gets nothing; the edit notifies only the newly mentioned member |
| 13a | US6 | Connect a SignalR client to `/hubs/notifications` with the assignee's bearer token (anonymous attempt first), then assign them another task | anonymous connection refused; `NotificationReceived` arrives with the stored notification |
| 13b | US4 | Connect SignalR clients as the PM and a member, call `WatchTask(taskId)` on both (and as an outsider), then post, edit and delete a comment | `true` for the PM and member, `false` for the outsider; each change sends `CommentsChanged(taskId)` to the watchers only |
| 14 | US7 | `POST /api/auth/forgot-password` for an existing and a made-up email; use the reset link twice | identical 202s; 204 then 400 |
| 15 | US7 | 5 bad passwords then the correct one | 401 (locked for 15 min) |
| 15b | US7 | `PUT /api/users/me/photo` with `me.PNG` (real PNG), `me.gif`, `me.webp` containing PNG bytes, an empty file, a 3 MB PNG | 204; then 400 on `file` for each of the others |
| 15c | US7 | `POST /api/auth/change-password/code` with a wrong, then the right current password; open the `password-change-code` `.eml`; `POST /api/auth/change-password` with a wrong code, then the emailed code; reuse the code | 400 on `currentPassword`; 202 `{ expiresAt }`; 400 on `code`; 204; 400 (single use) |
| 15d | US7 | With header `Accept-Language: ar`, `PUT /api/users/me/language {"language":"ar"}` and `PUT /api/users/me/profile` with `firstNameAr`/`lastNameAr`; then as PM (site in English) assign that user a task | 204; 200 with the Arabic names; the assignment `.eml` is in Arabic, right-to-left, greeting the Arabic name; the notification has a `data` map |
| 15a | US7 | Open `/register`, submit name + new email; open the activation `.eml` link (`/activate?...`), set a password | 202; activation page; redirected to `/login?activated=1`; sign-in works, role Member |
| 16 | US8 | `GET /api/dashboard/summary` as Admin, PM and Member; `GET /api/dashboard/tasks-by-status` | Admin counts all projects; PM only WEB (plus own tasks elsewhere); Member scope `Personal`; task card has `toDo` and no `blocked`; chart labels `New, ToDo, Active, Resolved, Closed` |
| 17 | — | `GET /health`; `GET /openapi/v1.json` | `Healthy`; document lists every path in the contract |

## Resilience check (SC-007)
Set `Email:Mode=Smtp` with an unreachable host, assign a task: the API returns success, the
outbox row shows `Pending` with increasing `retryCount`; switch back to `File` and restart —
the email is delivered.
