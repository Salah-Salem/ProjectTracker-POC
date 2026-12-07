# Project Tracker --- Product Requirements & Technical Specification

## 1. Project Overview

Build a web-based **Project Tracker** inspired by tools such as Trello
and Jira. The system will help an organization create and manage
projects, organize teams, assign and track tasks, record working time,
communicate updates, and monitor progress through dashboards.

The application will be developed using **ASP.NET Core**. It must
provide secure authentication, role- and project-based authorization,
CRUD operations, email communication, in-app notifications, and
reporting dashboards.

### 1.1 Main Goals

-   Centralize project, team, and task management.
-   Define clear responsibilities for Admins, Project Managers, Team
    Leaders, and Members.
-   Track task status, priority, deadlines, assignments, and logged
    time.
-   Notify users when relevant events happen.
-   Provide dashboards that summarize project and task progress.
-   Maintain an audit trail for important actions.

### 1.2 Suggested Technology Stack

The following stack is a recommended starting point and can be adjusted
during implementation.

  -----------------------------------------------------------------------
  Area                                Suggested technology
  ----------------------------------- -----------------------------------
  Backend                             ASP.NET Core Web API

  Runtime                             Current supported .NET LTS version

  Authentication                      ASP.NET Core Identity

  Authorization                       Role-based and resource-based
                                      authorization policies

  ORM                                 Entity Framework Core

  Database                            SQLite

  API documentation                   Swagger / OpenAPI

  Frontend                            React, Angular, or ASP.NET Core
                                      MVC/Razor Pages

  Email                               SMTP provider or an email service
                                      such as SendGrid

  Background jobs                     Hangfire or hosted background
                                      services

  Charts                              A frontend chart library such as
                                      Chart.js, Recharts, or ApexCharts

  Testing                             xUnit, integration tests, and API
                                      tests
  -----------------------------------------------------------------------

> Keep the backend independent of the frontend by exposing documented
> API endpoints. Use DTOs rather than returning database entities
> directly.

------------------------------------------------------------------------

## 2. User Roles

The system has four primary roles. A user's role determines their
general capabilities, while project membership and team relationships
determine which specific records they can access.

### 2.1 Admin

The Admin has full system access.

**Permissions** - Create, view, update, archive, and delete projects. -
View and manage all users. - Create, update, deactivate, and reactivate
user accounts. - Assign or change user roles. - Manage all project teams
and memberships. - Create, update, assign, and manage any task. - View
and manage all time logs. - View all dashboards, reports, and audit
records. - Configure system-wide settings and notification
preferences. - Access all projects regardless of project membership.

**Rules** - Admin is the only role allowed to create projects. -
Important administrative actions should be recorded in the audit log. -
Prevent accidental removal or deactivation of the last active Admin
account.

### 2.2 Project Manager

A Project Manager manages the projects to which they have been assigned
by an Admin.

**Permissions** - View assigned projects and their details. - Manage
project details within the permitted fields. - Manage project teams and
team membership. - Add or remove members from their projects. - Create,
update, and archive tasks in their projects. - Assign tasks to eligible
project members. - Change task status, priority, due date, and
description. - View project progress, task reports, and time logs. -
Comment on tasks and view project activity. - Receive notifications
related to their projects.

**Restrictions** - Cannot create a project. - Cannot manage users
outside their authorized project scope. - Cannot grant Admin privileges
or change system-wide roles. - Cannot access projects they are not
assigned to, unless explicitly granted access by an Admin.

### 2.3 Team Leader

A Team Leader manages the members of their own team within an assigned
project.

**Permissions** - View projects and teams to which they are assigned. -
View and manage their own team's membership, subject to Project Manager
rules. - Create and update tasks within their authorized project/team
scope. - Assign tasks to members of their own team. - Update task status
and priority. - View team task progress and team time logs. - Comment on
tasks and view relevant activity. - Receive notifications about their
team and assigned tasks.

**Restrictions** - Cannot create projects. - Cannot manage teams outside
their assigned scope. - Cannot assign tasks to users who are not
eligible members of the relevant project/team. - Cannot grant system
roles or access administrative settings.

### 2.4 Member

A Member works on projects and tasks assigned or made available to them.

**Permissions** - View projects they are a member of. - View tasks
available to their project/team, according to project visibility
settings. - View task details, comments, attachments, and activity. -
Assign an available task to themselves when self-assignment is enabled
and the task has no conflicting assignment. - Update the status of tasks
assigned to them, within the configured workflow. - Log time against
tasks they are allowed to work on. - Add comments and upload permitted
attachments. - Edit their own profile and notification preferences. -
View their own task list, workload, and time reports. - Receive
notifications relevant to them.

**Restrictions** - Cannot create or delete projects. - Cannot manage
project teams or other users. - Cannot assign tasks to other members. -
Cannot edit project settings. - Cannot modify or delete another user's
time logs. - Cannot access projects they do not belong to.

------------------------------------------------------------------------

## 3. Authorization and Access Rules

Implement authorization at both the role level and the resource level.

### 3.1 Authorization Layers

1.  **Authentication:** Confirms the identity of the user.
2.  **Role authorization:** Checks whether the user has a required
    system role.
3.  **Resource authorization:** Checks whether the user is allowed to
    access a specific project, team, task, or time log.
4.  **Ownership authorization:** Checks whether the user owns the
    record, such as their profile or time log.

Do not rely only on hiding frontend buttons. Every protected operation
must be validated by the backend.

### 3.2 General Permission Matrix

  -------------------------------------------------------------------------
  Capability             Admin        Project    Team Leader         Member
                                      Manager                
  ------------- -------------- -------------- -------------- --------------
  Create                   Yes             No             No             No
  projects                                                   

  View all                 Yes             No             No             No
  projects                                                   

  View assigned            Yes            Yes            Yes            Yes
  projects                                                   

  Manage users             Yes             No             No             No
  globally                                                   

  Manage                   Yes            Yes Limited to own             No
  project                                               team 
  membership                                                 

  Create tasks             Yes            Yes    Yes, within             No
                                                       scope 

  Assign tasks             Yes            Yes  Own team only             No
  to others                                                  

  Self-assign              Yes            Yes            Yes            Yes
  eligible                                                   
  tasks                                                      

  Update task              Yes            Yes    Yes, within Assigned tasks
  status                                               scope           only

  Log time                 Yes            Yes            Yes Yes, permitted
                                                                      tasks

  Edit own                 Yes            Yes            Yes            Yes
  profile                                                    

  View all                 Yes             No             No             No
  reports                                                    

  View project             Yes       Assigned            Own  Own permitted
  reports                            projects   team/project           data
                                                       scope 

  Manage system            Yes             No             No             No
  settings                                                   
  -------------------------------------------------------------------------

This matrix is a baseline. Enforce the more restrictive rule when a role
permission and a resource rule conflict.

### 3.3 Important Authorization Rules

-   A user must be an active user to sign in.
-   A user must be assigned to a project before accessing its restricted
    data.
-   A task assignee must be an active member of the task's project.
-   Team Leaders can assign tasks only to members of their own team.
-   Members can log time only against tasks they are authorized to
    access.
-   Members can edit or delete only their own time logs, subject to a
    configurable correction window.
-   Project Managers can manage only projects assigned to them.
-   Admin actions must be audited.
-   Use server-side policies or authorization handlers for project-,
    team-, and task-level checks.

------------------------------------------------------------------------

## 4. Functional Modules

### 4.1 Authentication and Account Management

Implement secure account management using ASP.NET Core Identity.

**Features** - Login and logout. - User registration or Admin-created
accounts (choose the preferred onboarding policy). - Forgot-password
flow. - Password reset through a time-limited, single-use token sent by
email. - Change password while signed in. - Email confirmation. -
Optional multi-factor authentication. - Lockout or throttling after
repeated failed login attempts. - Secure session/token handling. -
Deactivate and reactivate accounts.

**Acceptance criteria** - Passwords are never stored as plain text. -
Password-reset tokens expire and cannot be reused. - Authentication
endpoints return appropriate errors without revealing whether an email
address exists. - Deactivated users cannot authenticate.

### 4.2 User Profile

Every user has a profile and can edit their own permitted information.

**Profile fields** - First name. - Last name. - Display name. - Email
address. - Phone number (optional). - Profile photo (optional). - Job
title (optional). - Time zone. - Preferred language (optional). -
Notification preferences.

**Rules** - Users can update their own profile. - Only Admins can change
system roles and account status. - Email changes must be verified before
becoming the new sign-in email. - Profile-photo uploads must validate
file type and size.

> **As implemented:** photos must be named .png, .jpg, .jpeg or .webp
> (any case), their content must really be that image type (checked by
> file signature, and it must agree with the extension), and they must be
> non-empty and at most 2 MB (`PhotoRules`).

### 4.3 Project Management

Only Admins can create projects.

**Project fields** - Project name. - Project key/code (unique). -
Description. - Start date. - Target end date. - Actual completion
date. - Status: New, Active, On Hold, Resolved, Closed, or Archived. -
Priority: Low, Medium, High, or Critical. - Project Manager. - Created
by. - Created date and last updated date.

**Features** - Admin creates a project and assigns a Project Manager. -
Admin and authorized Project Managers can view project details. -
Project Manager manages the project team. - Project Manager can update
permitted project details. - Project can be placed On Hold, Resolved,
Closed, or Archived according to workflow rules. - Project page displays
its tasks, team, activity, and progress.

**Rules** - Project key must be unique. - A project must have an
assigned Project Manager before it becomes Active. - A project cannot be
hard-deleted if it has tasks, time logs, or audit history; use
archive/soft-delete instead. - Closing a project should require all
active tasks to be resolved or closed, unless an Admin overrides the
rule.

### 4.4 Team Management

A project can contain one or more teams. A team can contain a Team
Leader and multiple Members.

**Features** - Create teams within a project. - Assign a Team Leader. -
Add or remove team members. - View team workload and task progress. -
Prevent duplicate membership. - Reassign a Team Leader when necessary.

**Rules** - A team belongs to one project in the initial version. - A
user must be a project member to join one of its teams. - A Team Leader
must be assigned to the relevant project. - Removing a user from a
project must not erase their historical task or time-log records. - If a
user has active assigned tasks when removed, require reassignment or an
explicit Admin/Project Manager decision.

> **As implemented (2026-12-07):** a user can be on at most one team per
> project. Admins and the project's Project Manager can add any active
> user to a team (or assign them a task); a user from outside the project
> joins it automatically. Removing someone from a team also removes them
> from the project, so only Admins and the project's PM can do it; it is
> refused (409, listing the tasks) while they have open tasks in the
> project, unless the caller asks to unassign them (`openTasks=unassign`).
> The project's own PM only leaves the team.

### 4.5 Task Management

Tasks are the main work items in a project.

**Task fields** - Title. - Task key/number (unique within the project or
globally). - Description. - Project. - Team (optional). - Assignee. -
Reporter/creator. - Status. - Priority. - Start date. - Due date. -
Estimated effort (hours). - Logged effort (calculated from time logs). -
Labels/tags. - Created date and last updated date. - Resolution date.

**Suggested task statuses** - New - To Do - In Progress - In Review -
Blocked - Resolved - Closed - Reopened

> **As implemented (2026-12-07):** five statuses: **New, To Do, Active,
> Resolved, Closed**. In Progress became Active; In Review, Blocked and
> Reopened were dropped, and existing tasks and history in them were
> moved to Active (migration `UnifyTaskStatuses`). Workflow: New → To
> Do / Active; To Do → Active; Active → To Do / Resolved; Resolved →
> Closed / Active (reopen); Closed → Active (reopen). Reopening clears the
> resolution date but keeps the history. Admins and the project's PM can
> force Closed from any open status.

**Features** - Create, view, update, and archive tasks. - Assign or
reassign eligible users. - Self-assign eligible unassigned tasks. -
Change task status and priority. - Set start date and due date. - Add
comments and attachments. - Link related tasks or define parent/subtasks
(optional for the first release). - Filter and sort tasks by project,
team, assignee, status, priority, and due date. - Search tasks by title
or task key.

**Rules** - Every task belongs to exactly one project. - A task assignee
must belong to that project (as implemented, an Admin or PM assigning
someone from outside adds them to the project). - Team Leaders can assign only to their own
team. - Members can self-assign only tasks marked as available for
self-assignment. - A task cannot be marked Closed until it is Resolved,
unless an authorized user overrides the workflow. - Reopening a task
should preserve its previous resolution history. - Store status changes
in task history.

### 4.6 Task Comments and Attachments

**Comments** - Authorized project users can add comments to tasks. -
Users can edit or delete their own comments within a configurable time
window. - Admins and authorized managers can moderate comments when
necessary. - Record comment author and timestamps.

**Attachments** - Allow permitted users to upload task attachments. -
Validate file extensions, MIME types, and file sizes. - Store files
outside the public web root or in private object storage. - Download
access must be authorized against the related task. - Do not trust the
filename or MIME type supplied by the client.

### 4.7 Time Tracking

Members and other authorized users can record time spent on tasks.

**Time-log fields** - Task. - User. - Work date. - Duration (minutes or
decimal hours). - Description/work note. - Created date. - Last updated
date.

**Features** - Log time manually. - View personal time logs. - View
task-level and project-level time summaries. - Edit or delete own
entries within the permitted correction rules. - Authorized managers can
view time logs for their project/team. - Admin can view all time logs.

**Rules** - Duration must be greater than zero and within a configurable
maximum per entry. - Work date cannot be an invalid future date, unless
explicitly allowed. - Logged time must be associated with an authorized
task. - Keep an audit record when a time log is edited or deleted. -
Calculate actual effort from time logs rather than allowing users to
edit the total directly.

### 4.8 Notifications

Implement an in-app notification center.

**Notification events** - A user is assigned to a task. - A task is
reassigned. - A task is self-assigned. - A task status changes. - A task
due date changes. - A comment is added to a task the user follows or is
assigned to. - A user is added to or removed from a project/team. - A
project is placed On Hold, Resolved, or Closed. - A task is approaching
or has passed its due date. - A password-reset request is submitted
(email flow; do not expose sensitive token data in notifications).

**Notification fields** - Recipient user. - Notification type. -
Title. - Message. - Related entity type and ID. - Created date. - Read
date / IsRead. - Optional action URL or frontend route.

**Features** - Notification list. - Unread count. - Mark one
notification as read. - Mark all notifications as read. - Navigate to
the related project or task. - Paginate notification history.

**Technical guidance** - Create notifications through a centralized
service or domain-event handler. - Do not send email synchronously
inside a database transaction. - Persist the notification and an
email-outbox record as part of the business operation; send the email
asynchronously. - Make notification processing resilient to retries and
duplicate events.

> **As implemented:** notifications are also pushed live over SignalR
> (hub `/hubs/notifications`, authenticated by the `pt_at` cookie from
> origins in `Realtime:AllowedOrigins`); the list and unread count stay
> available over REST, so a lost connection only delays updates. The same
> hub keeps open task pages live: a client calls `WatchTask(taskId)`
> (allowed only if it can see the task) and receives `CommentsChanged`
> whenever a comment on that task is added, edited or deleted.

### 4.9 Email Notifications

Send transactional emails for important events.

**Required emails** 1. Task assignment: notify the newly assigned
member. 2. Task reassignment: notify the new assignee and, if
configured, the previous assignee. 3. Forgot password: send a secure
password-reset link. 4. Optional: project/team invitation, due-date
reminder, task status update, and account activation.

**Email requirements** - Use configurable SMTP or a transactional email
provider. - Keep credentials and API keys in secure
configuration/secrets, never in source control. - Use reusable HTML
email templates. - Include project/task name, relevant details, and a
link to the application. - Do not include passwords or password-reset
tokens in logs. - Record delivery status and retry transient failures. -
Provide an Admin-configurable option to enable/disable nonessential
email categories.

**Password-reset security** - Generate reset links using ASP.NET Core
Identity tokens. - Use HTTPS. - Make tokens time-limited and
single-use. - Avoid logging reset URLs or tokens. - Return a generic
response from the forgot-password endpoint.

### 4.10 Dashboard and Reports

Provide role-aware dashboards. Users should see only data they are
authorized to access.

**Dashboard summary cards** - Total projects. - New projects. - Active
projects. - Resolved projects. - Closed projects. - Total tasks. - New
tasks. - Active tasks. - Resolved tasks. - Closed tasks. - Overdue
tasks. - Tasks assigned to the current user.

**Charts** - Projects by status. - Tasks by status. - Tasks by
priority. - ~~Tasks created over time. - Tasks completed over time.~~
(dropped during implementation) -
Workload by team member. - Estimated effort vs. logged effort. - Overdue
tasks by project.

**Dashboard behavior by role** - **Admin:** system-wide metrics and all
projects. - **Project Manager:** metrics for assigned projects. - **Team
Leader:** metrics for their team and authorized projects. - **Member:**
personal tasks, upcoming deadlines, recent activity, and personal logged
time.

**Filters** - Date range. - Project. - Team. - Assignee. - Status. -
Priority.

**Reporting rules** - Dashboard totals must respect authorization
scope. - Define whether archived projects/tasks are included in each
metric. - Use consistent definitions for New, Active, Resolved, and
Closed. - Use server-side aggregation for large datasets; avoid
downloading every task to the browser just to calculate chart totals.

------------------------------------------------------------------------

## 5. CRUD Requirements

Implement Create, Read, Update, and Delete operations where appropriate.

  ------------------------------------------------------------------------------------------
  Entity         Create             Read           Update                     Delete /
                                                                              Archive
  -------------- ------------------ -------------- -------------------------- --------------
  User           Admin / configured Admin; users   Own profile; Admin manages Admin
                 onboarding         can view       account                    deactivates
                                    permitted                                 
                                    profiles                                  

  Project        Admin only         Authorized     Admin / assigned Project   Admin archives
                                    users          Manager                    

  Team           Admin / Project    Authorized     Admin / Project Manager /  Admin /
                 Manager            project users  scoped Team Leader         Project
                                                                              Manager
                                                                              archives

  Team           Admin / Project    Authorized     Admin / Project Manager    Admin /
  membership     Manager            team users                                Project
                                                                              Manager
                                                                              removes

  Task           Admin / Project    Authorized     Authorized                 Archive rather
                 Manager / Team     project users  creator/manager/assignee   than
                 Leader within                     fields by policy           hard-delete
                 scope                                                        

  Comment        Authorized project Authorized     Author within policy;      Author within
                 users              task users     moderator                  policy;
                                                                              moderator

  Time log       Authorized task    Owner and      Owner within policy; Admin Owner within
                 users              authorized                                policy; Admin
                                    managers                                  

  Notification   System-generated   Recipient      Mark read/unread           Optional
                                                                              retention
                                                                              cleanup
  ------------------------------------------------------------------------------------------

Use soft deletion or archival for business records that need to remain
available for reporting and audit purposes.

------------------------------------------------------------------------

## 6. Suggested Database Design

The following is a starting relational model. Refine column types,
indexes, constraints, and relationships during implementation.

### 6.1 Main Tables

#### Users

-   Id
-   FirstName
-   LastName
-   DisplayName
-   Email
-   EmailConfirmed
-   PhoneNumber
-   ProfilePhotoUrl
-   JobTitle
-   TimeZone
-   IsActive
-   CreatedAt
-   UpdatedAt

Use ASP.NET Core Identity tables and extend the Identity user rather
than implementing password storage yourself.

#### Projects

-   Id
-   Name
-   ProjectKey
-   Description
-   Status
-   Priority
-   StartDate
-   TargetEndDate
-   CompletedAt
-   ProjectManagerId
-   CreatedById
-   CreatedAt
-   UpdatedAt
-   IsArchived

#### Teams

-   Id
-   ProjectId
-   Name
-   Description
-   TeamLeaderId
-   CreatedAt
-   UpdatedAt
-   IsArchived

#### ProjectMembers

-   Id
-   ProjectId
-   UserId
-   JoinedAt
-   AddedById
-   IsActive

Add a unique constraint on ProjectId + UserId.

#### TeamMembers

-   Id
-   TeamId
-   UserId
-   JoinedAt
-   AddedById
-   IsActive

Add a unique constraint on TeamId + UserId.

#### Tasks

-   Id
-   ProjectId
-   TeamId (nullable)
-   Title
-   TaskKey
-   Description
-   Status
-   Priority
-   AssigneeId (nullable)
-   ReporterId
-   StartDate
-   DueDate
-   EstimatedMinutes
-   CreatedAt
-   UpdatedAt
-   ResolvedAt
-   IsArchived
-   AllowSelfAssignment

#### TaskStatusHistory

-   Id
-   TaskId
-   OldStatus
-   NewStatus
-   ChangedById
-   ChangedAt
-   Comment (nullable)

#### TaskComments

-   Id
-   TaskId
-   UserId
-   Content
-   CreatedAt
-   UpdatedAt
-   IsDeleted

#### TaskAttachments

-   Id
-   TaskId
-   UploadedById
-   OriginalFileName
-   StorageKey
-   ContentType
-   FileSize
-   UploadedAt

#### TimeLogs

-   Id
-   TaskId
-   UserId
-   WorkDate
-   DurationMinutes
-   Description
-   CreatedAt
-   UpdatedAt
-   IsDeleted

#### Notifications

-   Id
-   RecipientUserId
-   Type
-   Title
-   Message
-   RelatedEntityType
-   RelatedEntityId
-   ActionUrl
-   CreatedAt
-   ReadAt

#### EmailOutbox

-   Id
-   Recipient
-   TemplateKey
-   Payload
-   CreatedAt
-   ProcessedAt
-   RetryCount
-   LastError
-   Status

#### AuditLogs

-   Id
-   ActorUserId
-   Action
-   EntityType
-   EntityId
-   OldValues (optional)
-   NewValues (optional)
-   CreatedAt
-   IpAddress (optional; apply privacy and retention policies)

### 6.2 Relationships

-   One Project has many Teams.
-   One Project has many ProjectMembers.
-   One Project has many Tasks.
-   One Team belongs to one Project.
-   One Team has many TeamMembers.
-   One Task belongs to one Project and may belong to one Team.
-   One Task may have one current Assignee.
-   One Task has many Comments, Attachments, TimeLogs, and StatusHistory
    records.
-   One User can belong to many Projects and Teams.
-   One User can have many Notifications and TimeLogs.

### 6.3 SQLite Implementation Notes

- Use the EF Core SQLite provider: `Microsoft.EntityFrameworkCore.Sqlite`.
- Store the database file in a persistent application-data location, not a temporary deployment directory.
- Configure the connection string through environment-specific configuration; do not hard-code deployment paths.
- SQLite is a strong fit for a learning project, a proof of concept, and applications with modest write concurrency.
- SQLite allows many readers but serializes writes. Keep write transactions short and handle `SQLITE_BUSY`/database-locked errors with a bounded retry strategy where appropriate.
- Enable foreign-key enforcement for connections and verify it is active.
- Use EF Core migrations to create and evolve the schema. Review generated migrations because SQLite has limitations around some schema alterations.
- Use UTC timestamps and integer minutes for time tracking as described below.
- If the application later requires many concurrent writers, multiple application instances sharing a database, or advanced database operations, reassess whether SQLite remains suitable before scaling.

### 6.3 Data Integrity

-   Use foreign keys for relationships.
-   Add indexes to commonly filtered fields such as ProjectId, Status,
    AssigneeId, DueDate, and CreatedAt.
-   Enforce unique project keys and task keys.
-   Use UTC for stored timestamps; convert to the user's time zone for
    display.
-   Use decimal-safe or integer-minute storage for effort; integer
    minutes are recommended.
-   Use concurrency handling (such as a row-version column) for records
    that may be edited by multiple users.
-   Avoid cascading deletes for records that need historical retention.

------------------------------------------------------------------------

## 7. Suggested API Structure

Use REST-style endpoints and consistent response/error formats. Exact
routes can be refined during implementation.

### Authentication

-   `POST /api/auth/login`
-   `POST /api/auth/logout`
-   `POST /api/auth/forgot-password`
-   `POST /api/auth/reset-password`
-   `POST /api/auth/change-password`
-   `POST /api/auth/confirm-email`
-   `GET /api/auth/me`

### Users and Profiles

-   `GET /api/users`
-   `GET /api/users/{id}`
-   `POST /api/users`
-   `PUT /api/users/{id}`
-   `PATCH /api/users/{id}/status`
-   `GET /api/users/me/profile`
-   `PUT /api/users/me/profile`

### Projects

-   `GET /api/projects`
-   `GET /api/projects/{id}`
-   `POST /api/projects` (Admin only)
-   `PUT /api/projects/{id}`
-   `PATCH /api/projects/{id}/status`
-   `POST /api/projects/{id}/archive`

### Teams

-   `GET /api/projects/{projectId}/teams`
-   `POST /api/projects/{projectId}/teams`
-   `GET /api/teams/{id}`
-   `PUT /api/teams/{id}`
-   `POST /api/teams/{id}/members`
-   `DELETE /api/teams/{id}/members/{userId}` (also removes the user from the project; `?openTasks=unassign`)
-   `POST /api/teams/{id}/archive`
-   `GET /api/users/assignable` (users an Admin/PM may assign or add)

### Tasks

-   `GET /api/projects/{projectId}/tasks`
-   `GET /api/tasks/{id}`
-   `POST /api/projects/{projectId}/tasks`
-   `PUT /api/tasks/{id}`
-   `PATCH /api/tasks/{id}/status`
-   `PATCH /api/tasks/{id}/assignee`
-   `POST /api/tasks/{id}/self-assign`
-   `POST /api/tasks/{id}/comments`
-   `POST /api/tasks/{id}/attachments`

### Time Tracking

-   `GET /api/tasks/{taskId}/time-logs`
-   `POST /api/tasks/{taskId}/time-logs`
-   `PUT /api/time-logs/{id}`
-   `DELETE /api/time-logs/{id}`

### Notifications

-   `GET /api/notifications`
-   `GET /api/notifications/unread-count`
-   `PATCH /api/notifications/{id}/read`
-   `PATCH /api/notifications/read-all`

### Dashboard

-   `GET /api/dashboard/summary`
-   `GET /api/dashboard/projects-by-status`
-   `GET /api/dashboard/tasks-by-status`
-   `GET /api/dashboard/tasks-by-priority`
-   `GET /api/dashboard/workload`
-   `GET /api/dashboard/effort`
-   `GET /api/dashboard/overdue-by-project`
-   `GET /api/dashboard/time-summary`

**API conventions** - Use request/response DTOs. - Validate input on the
server. - Use pagination, sorting, and filtering for collection
endpoints. - Return suitable HTTP status codes. - Keep error responses
consistent, preferably using Problem Details. - Do not expose internal
exception messages or sensitive database details. - Apply authorization
to every endpoint, including nested resources.

------------------------------------------------------------------------

## 8. Application Architecture

A maintainable ASP.NET Core solution can be organized into the following
projects:

``` text
ProjectTracker.slnx
│
├── src/
│   ├── ProjectTracker.Api/
│   │   ├── Endpoints/  (Auth, Users, Projects, Teams, Tasks, TimeLogs, Notifications, Dashboard, Admin)
│   │   ├── Middleware/
│   │   ├── Filters/
│   │   ├── Extensions/
│   │   ├── Configuration/
│   │   ├── wwwroot/
│   │   └── Program.cs
│   │
│   ├── ProjectTracker.Application/
│   │   ├── Features/  (Authentication, Users, Projects, Teams, Tasks, TimeTracking,
│   │   │              Notifications, Dashboard, Admin — each with Commands/, Queries/, DTOs/, Validators/)
│   │   ├── Abstractions/  (Persistence, Identity, Email, Notifications, FileStorage, CurrentUser)
│   │   ├── Behaviors/
│   │   ├── Common/
│   │   └── DependencyInjection.cs
│   │
│   ├── ProjectTracker.Domain/
│   │   ├── Entities/
│   │   ├── Enums/
│   │   ├── ValueObjects/
│   │   ├── Events/
│   │   ├── Exceptions/
│   │   ├── Specifications/
│   │   └── Common/
│   │
│   └── ProjectTracker.Infrastructure/
│       ├── Persistence/  (Context, Configurations, Migrations, Repositories, Seed)
│       ├── Identity/
│       ├── Email/  (Templates, Services)
│       ├── Notifications/
│       ├── BackgroundJobs/
│       ├── FileStorage/
│       ├── Services/
│       └── DependencyInjection.cs
│
└── tests/
    ├── ProjectTracker.UnitTests/
    ├── ProjectTracker.IntegrationTests/
    └── ProjectTracker.ArchitectureTests/
```

### Architecture responsibilities

-   **API:** HTTP endpoints, authentication configuration, middleware,
    and request handling.
-   **Application:** Use cases, business workflows, DTOs, validation,
    and authorization requirements.
-   **Domain:** Core entities, enums, business rules, and domain events.
-   **Infrastructure:** EF Core with the SQLite provider, Identity persistence, email
    provider, file storage, and background jobs.
-   **Tests:** Unit and integration coverage.

Avoid putting business rules directly in controllers. Controllers should
remain thin and delegate work to application services/use cases.

### Web app (POC-frontend)

The user interface is the Next.js app in `../POC-frontend` (spec
`specs/003-web-ui-core`). It supersedes the built-in `wwwroot` pages
(`login.html`, `register.html`, `activate.html`), which remain only as a
fallback for poking at the API. For local runs, `appsettings.Development.json`
sets `Email:AppBaseUrl` to `http://localhost:3000`, so the links in emails
(activation, invitation, password reset, email change, task and project
links) open the web app's pages.

------------------------------------------------------------------------

## 9. Security Requirements

-   Use ASP.NET Core Identity for password hashing and account
    management.
-   Enforce HTTPS in deployed environments.
-   Apply authorization on the server for every protected resource.
-   Validate and normalize user input.
-   Protect against SQL injection by using EF Core parameterized
    queries.
-   Protect against cross-site scripting by encoding untrusted content
    in the UI.
-   Configure CORS narrowly for trusted frontend origins.
-   Apply rate limiting to login, password-reset, and other sensitive
    endpoints.
-   Store secrets in environment variables or a secure secret store.
-   Validate uploaded files and store them privately.
-   Avoid exposing sensitive information in logs and API errors.
-   Use secure cookies for cookie-based authentication, or a properly
    configured token strategy if using a separate SPA.
-   Apply CSRF protection when using cookie-based authentication.
-   Use audit logs for sensitive administrative and workflow actions.
-   Define data retention and deletion policies.

------------------------------------------------------------------------

## 10. Non-Functional Requirements

### Performance

-   Paginate task, project, user, and notification lists.
-   Add database indexes for common filters.
-   Use asynchronous I/O.
-   Avoid N+1 database queries.
-   Aggregate dashboard data in the database.
-   Cache only data where invalidation rules are clear.

### Reliability

-   Use database transactions for multi-step business operations.
-   Use an outbox/background-job approach for email delivery.
-   Retry transient email/provider failures safely.
-   Make background processing idempotent.
-   Log errors with correlation IDs.

### Usability

-   Provide responsive layouts for desktop, tablet, and mobile.
-   Show clear loading, empty, success, and error states.
-   Confirm destructive or irreversible actions.
-   Provide useful filters and search.
-   Display dates and times in the user's configured time zone.

### Maintainability

-   Use dependency injection.
-   Keep business logic out of controllers.
-   Use centralized validation and exception handling.
-   Document APIs with Swagger/OpenAPI.
-   Use migrations for database changes.
-   Add automated tests for important business rules.

------------------------------------------------------------------------

## 11. Key Business Workflows

### 11.1 Create a Project

1.  Admin opens the project creation page.
2.  Admin enters project information.
3.  Admin selects a Project Manager.
4.  Backend validates the project key and manager.
5.  Project is saved.
6.  Project Manager receives an in-app notification and optional email.
7.  Project Manager adds teams and project members.

### 11.2 Assign a Task

1.  An authorized Project Manager or Team Leader opens a project.
2.  They create a task and enter its details.
3.  They select an eligible assignee.
4.  Backend validates project membership and assignment scope.
5.  Task and assignment history are saved.
6.  The assignee receives an in-app notification.
7.  An assignment email is queued and sent in the background.

### 11.3 Self-Assign a Task

1.  Member opens the available tasks list.
2.  Member selects a task that allows self-assignment.
3.  Backend checks project membership, task availability, and current
    assignment.
4.  Backend assigns the task if all checks pass.
5.  The task activity/history is updated.
6.  Relevant users receive notifications according to preferences.

### 11.4 Log Time

1.  User opens an authorized task.
2.  User enters work date, duration, and work description.
3.  Backend validates the task access and duration.
4.  Time log is saved.
5.  Task logged effort and relevant dashboard summaries are recalculated
    or queried.
6.  Authorized managers can see the updated time report.

### 11.5 Forgot Password

1.  User submits their email address.
2.  Backend returns a generic success response.
3.  If the account exists and is eligible, Identity generates a reset
    token.
4.  A reset link is sent by email.
5.  User opens the link and submits a new password.
6.  Backend validates the token and updates the password.
7.  The token cannot be reused.

------------------------------------------------------------------------

## 12. Dashboard Status Definitions

Use consistent definitions across dashboard cards, charts, filters, and
reports.

  -----------------------------------------------------------------------
  Status                              Meaning
  ----------------------------------- -----------------------------------
  New                                 Created but work has not started

  Active                              Work is currently in progress

  Resolved                            Work is completed from the
                                      assignee's perspective and awaits
                                      any required final closure

  Closed                              Work is formally completed and no
                                      further work is expected

  On Hold                             Work is paused; use for projects
                                      and optionally tasks

  Reopened                            Previously resolved work has become
                                      active again
  -----------------------------------------------------------------------

For charts that group tasks into four requested categories: - **New:**
New and To Do. - **Active:** In Progress, In Review, and Blocked
(consider showing Blocked separately as a secondary metric). -
**Resolved:** Resolved. - **Closed:** Closed.

Document these mappings in the application so the dashboard does not
count statuses inconsistently.

> **As implemented (2026-12-07):** there is no grouping. With five task
> statuses (New, To Do, Active, Resolved, Closed) the summary cards and the
> tasks-by-status chart count each status on its own, in workflow order,
> and every page shows a status with the same colour and icon. "Reopened"
> and "On Hold" are not task statuses (On Hold exists for projects only).

------------------------------------------------------------------------

## 13. Testing Strategy

### Unit tests

-   Role and resource authorization rules.
-   Project creation restrictions.
-   Project membership validation.
-   Task assignment eligibility.
-   Team Leader assignment scope.
-   Member self-assignment rules.
-   Task status transitions.
-   Time-log validation.
-   Dashboard aggregation logic.

### Integration tests

-   Authentication and password reset.
-   Project and team CRUD operations.
-   Task creation and assignment.
-   Notification creation.
-   Email outbox processing.
-   Time-log creation and access control.
-   Dashboard authorization and filtering.

### Security tests

-   A Member cannot access another project's restricted task.
-   A Team Leader cannot assign a task to a user outside their team.
-   A Project Manager cannot modify an unassigned project.
-   A user cannot edit another user's profile or time log.
-   A non-Admin cannot create a project.
-   An unauthenticated user cannot access protected endpoints.

------------------------------------------------------------------------

## 14. Suggested Development Phases

### Phase 1 --- Foundation

-   Create solution and projects.
-   Configure SQLite and EF Core using Microsoft.EntityFrameworkCore.Sqlite.
-   Configure ASP.NET Core Identity.
-   Add roles and seed an initial Admin account.
-   Add global exception handling, validation, and Swagger.
-   Implement profile management.

### Phase 2 --- Projects and Teams

-   Project CRUD for Admin.
-   Project Manager assignment.
-   Project membership.
-   Team CRUD and Team Leader assignment.
-   Team membership management.
-   Resource-based authorization.

### Phase 3 --- Tasks

-   Task CRUD.
-   Task assignment and reassignment.
-   Member self-assignment.
-   Task status workflow and history.
-   Comments and attachments.

### Phase 4 --- Time Tracking

-   Create, edit, and view time logs.
-   Calculate task/project effort.
-   Add personal and team time summaries.

### Phase 5 --- Notifications and Email

-   In-app notification center.
-   Task assignment emails.
-   Forgot-password email flow.
-   Email templates and outbox/background processing.
-   Due-date reminders.

### Phase 6 --- Dashboard and Reports

-   Role-aware summary cards.
-   Project and task status charts.
-   Priority and workload charts.
-   Time and effort reports.
-   Filters and date ranges.

### Phase 7 --- Quality and Deployment

-   Unit and integration tests.
-   Security review.
-   Performance improvements.
-   Logging and monitoring.
-   Deployment configuration and environment secrets.
-   User acceptance testing.

------------------------------------------------------------------------

## 15. MVP Scope

For the first usable release, prioritize:

1.  Authentication and four roles.
2.  User profile management.
3.  Admin-only project creation.
4.  Project Manager assignment and project membership.
5.  Team and Team Leader management.
6.  Task creation, assignment, and status updates.
7.  Member self-assignment.
8.  Time logging.
9.  Task assignment email and forgot-password email.
10. In-app notifications.
11. Role-aware dashboard with project/task status charts.

Defer advanced features such as recurring tasks, Gantt charts, Kanban
customization, task dependencies, subtasks, real-time chat, advanced
automation, and custom workflows until the MVP is stable.

------------------------------------------------------------------------

## 16. Definition of Done

A feature is complete when:

-   Its business rules are implemented in the backend.
-   Authentication and authorization are enforced server-side.
-   Input validation and appropriate error responses are implemented.
-   Database changes are included in EF Core migrations.
-   Relevant audit/history records are created.
-   Notifications and emails are triggered where required.
-   Unit and/or integration tests cover important success and failure
    cases.
-   API documentation is updated.
-   The frontend handles loading, empty, success, and error states.
-   The feature has been tested using each relevant role.

------------------------------------------------------------------------

## 17. Open Decisions Before Implementation

Confirm these decisions before finalizing the architecture:

1.  **Frontend:** React, Angular, or ASP.NET Core MVC/Razor Pages?
2.  **Authentication model:** Cookie-based authentication or JWT for a
    separate SPA?
3.  **Project membership:** Can a user belong to multiple projects? The
    proposed design supports this.
4.  **Team membership:** Can a user belong to multiple teams in the same
    project? The proposed design supports this unless restricted by a
    business rule.
5.  **Task assignment:** Should tasks support multiple assignees, or one
    responsible assignee? The initial design uses one assignee.
6.  **Task visibility:** Can all project members see all project tasks,
    or only tasks assigned to their team?
7.  **Workflow:** Should task statuses be fixed, or configurable by
    Admin?
8.  **Email provider:** SMTP, SendGrid, or another provider?
9.  **Real-time notifications:** Is polling sufficient for the MVP, or
    is SignalR required?
10. **Deployment:** IIS, Azure App Service, Docker, or another hosting
    environment?

**Decisions taken** (as implemented, 2026-12-07; details in `specs/`):

1.  Frontend: a separate Next.js 16 / React 19 app (`POC-frontend`).
2.  Authentication: JWT access and refresh tokens, held by the web app's
    same-origin BFF in HttpOnly cookies.
3.  Project membership: yes, a user can belong to many projects.
4.  Team membership: no, at most one team per project (teams in
    different projects are fine).
5.  Task assignment: one assignee per task.
6.  Task visibility: all project members see all of the project's tasks.
7.  Workflow: fixed, five statuses (New, To Do, Active, Resolved,
    Closed); see §4.5.
8.  Email: SMTP, or `.eml` files for local runs (`Email:Mode`), sent
    through an outbox.
9.  Real-time notifications: SignalR, with the REST endpoints as the
    fallback.
10. Deployment: still open. The database is SQLite rather than SQL
    Server.

**Recommended starting point:** Build an ASP.NET Core Web API with
Identity, EF Core, and SQL Server; implement role plus resource-based
authorization; start with a single assignee per task and fixed statuses;
use an email outbox with a background worker; and deliver the MVP in the
phases above.
