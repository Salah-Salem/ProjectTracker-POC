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
| 6 | US2 | Add a non-member to the team | 409 |
| 7 | US3 | As PM `POST /api/projects/{id}/tasks` with an assignee | 201 key `WEB-1`; assignee has 1 unread notification; assignment `.eml` appears within ~10 s |
| 8 | US3 | `PATCH /api/tasks/{id}/status` New→InProgress→Resolved→Closed; then `GET /history` | Each 200; history shows 3 transitions |
| 9 | US3 | As TeamLeader assign a task to a user outside their team | 403 |
| 10 | US4 | Create a task with `allowSelfAssignment=true`; as Member `POST /api/tasks/{id}/self-assign`; repeat as another Member | 200; 409 |
| 11 | US4 | As a Member of another project `GET /api/tasks/{id}` | 404 |
| 12 | US5 | As Member `POST /api/tasks/{id}/time-logs` 90 min today; then 0 min; then tomorrow | 201 and task `loggedMinutes` = 90; 400; 400 |
| 13 | US6 | As assignee `GET /api/notifications/unread-count`, then `PATCH /api/notifications/read-all` | count ≥ 1, then 0 |
| 14 | US7 | `POST /api/auth/forgot-password` for an existing and a made-up email; use the reset link twice | identical 202s; 204 then 400 |
| 15 | US7 | 5 bad passwords then the correct one | 401 (locked for 15 min) |
| 15a | US7 | Open `/register`, submit name + new email; open the activation `.eml` link (`/activate?...`), set a password | 202; activation page; redirected to `/login?activated=1`; sign-in works, role Member |
| 16 | US8 | `GET /api/dashboard/summary` as Admin, PM and Member | Admin counts all projects; PM only WEB; Member scope `Personal` |
| 17 | — | `GET /health`; `GET /openapi/v1.json` | `Healthy`; document lists every path in the contract |

## Resilience check (SC-007)
Set `Email:Mode=Smtp` with an unreachable host, assign a task: the API returns success, the
outbox row shows `Pending` with increasing `retryCount`; switch back to `File` and restart —
the email is delivered.
