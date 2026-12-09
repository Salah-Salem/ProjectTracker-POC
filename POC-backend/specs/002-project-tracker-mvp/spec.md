# Feature Specification: Project Tracker MVP

**Feature Branch**: `002-project-tracker-mvp`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "run README.md file" — the feature is the Project Tracker product
described in the repository's `README.md` (Product Requirements & Technical Specification),
scoped to its §15 MVP.

## Clarifications

### Session 2026-12-03

- Q: Back-end service only, or service plus a web user interface? → A: Service only — a
  documented programmatic interface for every MVP capability; screens are a later feature.
- Q: How are new user accounts created? → A: Admin-created only; the user sets their password
  through an emailed, time-limited invitation link. No public sign-up.
- Q: Which tasks can a Member see in a project they belong to? → A: All tasks in that project;
  assignment and editing rules still apply.

### Session 2026-12-03 (change request)

- Remove the user time zone: no `timeZone` field on users or in any API; all dates are UTC and
  "today" (time-log future-date check) is the UTC calendar date.
- Public self-registration is now allowed (supersedes "Admin-created only"): anyone can register
  with name and email, receives an activation email whose link opens an activation page to set a
  password (single use, 72 h), and is then sent to the sign-in page. Self-registered accounts get
  the Member role. Admins can still create accounts by invitation.

### Session 2026-12-06

- Q: Who can be assigned a task or added to a team, and must they already be in the project? →
  A: Admins and the project's Project Manager may pick any active user (a picker lists active
  non-Admin users); someone outside the project joins it in the same action (notified as a new
  project member). A team leader outside the project joins the project and the team the same way.
  Team Leaders can assign only members of the task's team and can add only existing project
  members to their own team. Inactive users are always refused.
- Q: Must notifications wait for a refresh? → A: No (supersedes the "load or refresh" assumption):
  every stored notification is also pushed in real time to the recipient's open sessions once the
  change is committed; the stored notification stays the source of truth and the inbox catches up
  if a push is missed.
- Q: Who is notified of a new comment? → A: The assignee and reporter, plus the Team Leader of the
  task's team and the Team Leaders of the commenter's teams in that project — never the author.
- Q: Is the "tasks created and completed over time" chart kept? → A: No, it is removed.
- Q: What does each role's dashboard cover? → A: Admin: the whole system; Project Manager: the
  projects they manage plus tasks assigned to them anywhere; Team Leader: their teams' tasks plus
  their own; Member: their own tasks. Every role also sees the projects they work on (membership or
  an assigned task), their own upcoming deadlines (open tasks due in the next 7 days) and the time
  they logged themselves in the date range.

### Session 2026-12-07

- Q: Can a user be on several teams of one project? → A: No (supersedes "multiple teams within a
  project"): at most one non-archived team per project, team leaders included; teams in different
  projects are fine.
- Q: What does removing a team member do? → A: It also removes them from the team's project, so only
  Admins and the project's Project Manager may do it. Open assigned tasks in the project block the
  removal (the refusal lists them) unless the caller asks to unassign them. The project's own
  Project Manager only leaves the team.
- Q: What are the profile photo rules? → A: The file name must end in .png, .jpg, .jpeg or .webp
  (any case), the content must really be that image type, the file must not be empty and must be at
  most 2 MB.
- Q: Which task statuses exist? → A: Five (supersedes the eight-status list): New, To Do, Active,
  Resolved, Closed. In Progress became Active; In Review, Blocked and Reopened are retired and
  existing tasks and history in them become Active. Workflow: New → To Do/Active; To Do → Active;
  Active → To Do/Resolved; Resolved → Closed/Active (reopen); Closed → Active (reopen). Admins and
  the project's Project Manager can still force Closed. There is no status grouping any more: cards
  and charts count each status separately (no Blocked counter).
- Q: Should comments appear live for others viewing the same task? → A: Yes. A client looking at a
  task can ask to watch it over the notification hub (only if it may see the task); whenever a
  comment on that task is added, edited or deleted, every watcher is told at once (only the task id
  is sent; clients refetch the comments, so each viewer gets their own rights) (FR-041).

### Session 2026-12-08/09

- Q: May a task's start or due date be in the past? → A: Not when it is set or changed: a new or
  changed start or due date must be today (UTC) or later. A date that is unchanged on edit is kept
  even if it has passed, so other fields can still be saved. Task-list filters may still query past
  dates (FR-045).
- Q: What do compact user references carry? → A: Besides id, display name and email, every user
  reference inside another resource (assignee, reporter, team leader, member, comment author,
  time-summary user, assignable user) also carries first name, last name and whether the user has a
  photo, so clients can show initials or the photo without another request.
- Q: Is the current password enough to change a password? → A: No (supersedes Story 7 scenario 3's
  single step). Changing a password takes two steps: the user proves the current password and gets
  a 6-digit security code by email; they then send the current password, the new password and the
  code. The code is valid for 5 minutes, works once, is replaced by a newer request, and is
  discarded after 5 wrong guesses. Only a hash of the code is stored; expired, used or locked codes
  are purged every minute (FR-043).
- Q: Can people be mentioned in comments? → A: Yes. Comment text may mention users with the markup
  `@[Display Name](userId)`. Each mentioned user who can see the task (an active user who is an
  active member of the project, or its Project Manager) gets a "you were mentioned" notification;
  someone both mentioned and a normal comment recipient gets only the mention. Editing a comment
  notifies only people newly mentioned by the edit. Mentions of anyone outside the project are
  ignored, so a mention never reveals a task (FR-042).
- Q: Which languages does the service write in? → A: English and Arabic. Users may add an optional
  Arabic first and last name. The service remembers the language each user last used the site in
  (set at registration, at sign-in and whenever they switch language), and writes every email in
  one of the two: the site's current language when the recipient is the one acting (or the request
  is anonymous, such as forgot-password), otherwise the recipient's remembered language. Arabic
  emails use the Arabic name when set. Notifications keep an English title and message and also
  carry the values a client needs to show them in the reader's language (FR-044).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Admin sets up people and projects (Priority: P1)

An Admin signs in, creates user accounts with one of four roles (Admin, Project Manager, Team
Leader, Member), and creates a project with a unique key and an assigned Project Manager. No
other role can create projects or manage users system-wide.

**Why this priority**: Nothing else in the system can happen until people and projects exist.
This is the foundation every other story builds on.

**Independent Test**: Sign in as the initial Admin, create a Project Manager account and a
project assigned to that manager, then confirm the manager can sign in and sees only that
project, while a non-Admin attempting to create a project is refused.

**Acceptance Scenarios**:

1. **Given** a fresh installation, **When** the initial Admin signs in with the configured
   credentials, **Then** access is granted with full Admin capabilities.
2. **Given** a signed-in Admin, **When** they create a user with name, email and role
   "Project Manager", **Then** the account exists, is active, and can sign in after completing
   onboarding.
3. **Given** a signed-in Admin and an active Project Manager, **When** the Admin creates a
   project with key "WEB" and that manager, **Then** the project is saved with status New and
   the manager is notified.
4. **Given** a project with key "WEB" exists, **When** an Admin creates another project with key
   "web" or "WEB", **Then** it is rejected because the key is not unique.
5. **Given** a signed-in Project Manager, Team Leader or Member, **When** they attempt to create
   a project or manage another user's account, **Then** the request is refused.
6. **Given** a deactivated user, **When** they try to sign in, **Then** sign-in fails with a
   generic message.
7. **Given** only one active Admin exists, **When** someone attempts to deactivate or demote
   that Admin, **Then** the change is refused.

---

### User Story 2 - Project Manager builds the project team (Priority: P1)

A Project Manager adds members to their project, creates teams inside it, assigns a Team Leader
to each team, and adds or removes team members. Managers can act only on projects assigned to
them. Team Leaders can add existing project members to their own team.

**Why this priority**: Task assignment rules depend on project and team membership, so teams
must exist before work can be assigned.

**Independent Test**: As a Project Manager, add three users to the project, create a team, make
one of them Team Leader and add another as a member; confirm duplicates and a second team in the
same project are refused, a Team Leader cannot add a non-project user, a user the manager adds
from outside joins the project, and a different manager cannot modify this project.

**Acceptance Scenarios**:

1. **Given** a Project Manager assigned to project WEB, **When** they add an active user to the
   project, **Then** that user becomes a project member and is notified.
2. **Given** a project member, **When** the manager creates team "Frontend" with that member as
   Team Leader, **Then** the team exists within WEB with that leader.
3. **Given** an active user who is not a member of WEB, **When** the manager (or an Admin) adds
   them to a WEB team or makes them Team Leader, **Then** they join WEB and the team in the same
   action and are notified; **When** a Team Leader tries to add them, **Then** the request is
   refused. A Team Leader must have the Team Leader role.
4. **Given** a user already in team "Frontend", **When** they are added again, or added to
   (or made leader of) another non-archived team of WEB, **Then** the request is refused; teams
   in other projects are not affected.
5. **Given** a Project Manager not assigned to WEB, **When** they try to change WEB's details,
   members or teams, **Then** the request is refused.
6. **Given** a project member with open assigned tasks, **When** the manager removes them from
   the project, **Then** the system requires the tasks to be reassigned or explicitly left
   unassigned first, and the user's past task and time records are kept.
7. **Given** a Team Leader, **When** they add existing project members to their own team, **Then**
   the change succeeds; changes to other teams, and removing team members, are refused.
8. **Given** a team member of WEB, **When** an Admin or the manager removes them from the team,
   **Then** they are also removed from WEB (with the same open-task rule as scenario 6: the refusal
   lists their open tasks unless the caller chooses to unassign them); the project's own Project
   Manager only leaves the team.

---

### User Story 3 - Create, assign and progress tasks (Priority: P1)

Project Managers (anywhere in their projects) and Team Leaders (within their team) create tasks,
assign them to eligible users, and move them through a fixed status workflow. Every status
change is recorded in the task's history.

**Why this priority**: Tasks are the core work item; this story turns the tracker into a usable
tool.

**Independent Test**: As a Project Manager create a task, assign it to a project member, and
move it New → Active → Resolved → Closed; confirm the history lists each change, that a
Team Leader cannot assign outside their team, and that Closed cannot be reached without Resolved.

**Acceptance Scenarios**:

1. **Given** a Project Manager on WEB, **When** they create a task with a title, priority and due
   date, **Then** it gets a unique key (e.g., "WEB-1"), status New, and the manager as reporter.
2. **Given** a task in WEB, **When** the manager assigns it to an active WEB member, **Then** the
   assignee is set, the assignee is notified in-app, and an assignment email is sent.
3. **Given** a Team Leader of "Frontend", **When** they assign a task to a user outside
   "Frontend", **Then** the request is refused.
4. **Given** a Team Leader, **When** they try to assign a task to someone who is not an active
   member of the task's project, **Then** the request is refused; **Given** an Admin or the
   project's Project Manager, **When** they assign an active user outside the project, **Then**
   that user joins the project in the same action (and is notified); an inactive assignee is
   always refused.
5. **Given** a task, **When** its status changes, **Then** a history entry records old status,
   new status, who changed it and when.
6. **Given** a task that is not Resolved, **When** a non-Admin sets it to Closed, **Then** the
   change is refused; an Admin or the project's Project Manager may override.
7. **Given** a Resolved or Closed task, **When** it is reopened (moved back to Active), **Then**
   its resolution date is cleared and its earlier resolution remains visible in its history.
8. **Given** a project's task list, **When** a user filters by team, assignee, status, priority
   or due date, sorts, or searches by title or key, **Then** only matching tasks they are allowed
   to see are returned, a page at a time.
9. **Given** a reassigned task, **When** the assignee changes, **Then** the new assignee is
   notified in-app and by email, and the previous assignee is notified in-app.
10. **Given** a new task, or an edit that sets or changes its start or due date, **When** that date
    is before today (UTC), **Then** the request is refused on that field; **Given** an edit that
    leaves an already-past date unchanged, **When** it is saved, **Then** it succeeds.

---

### User Story 4 - Members pick up and work on tasks (Priority: P2)

Members see the tasks visible to them, self-assign unassigned tasks marked as open for
self-assignment, update the status of tasks assigned to them, and comment on tasks.

**Why this priority**: Lets team members pull work themselves and report progress, reducing
manager overhead, but managers can already assign work via Story 3.

**Independent Test**: As a Member, open the available-tasks list, self-assign an eligible task,
move it to Active, add a comment; confirm a task not open for self-assignment and a task
in another project cannot be taken, and that the Member cannot change another person's task.

**Acceptance Scenarios**:

1. **Given** an unassigned task open for self-assignment in the Member's project, **When** the
   Member self-assigns it, **Then** they become the assignee and relevant users are notified.
2. **Given** a task that is already assigned or not open for self-assignment, **When** a Member
   tries to self-assign it, **Then** the request is refused.
3. **Given** two Members self-assigning the same task at the same moment, **When** both requests
   arrive, **Then** exactly one succeeds and the other is told the task is no longer available.
4. **Given** a task assigned to the Member, **When** they change its status within the workflow,
   **Then** the change is saved and recorded in history; on tasks not assigned to them, status
   changes are refused.
5. **Given** a task the Member can see, **When** they add a comment, **Then** the comment is
   saved with author and time, and the assignee, the reporter, the Team Leader of the task's team
   and the Team Leaders of the author's teams in that project are notified (except the author).
6. **Given** a comment the Member wrote, **When** they edit or delete it within 15 minutes,
   **Then** the change succeeds; afterwards it is refused. Admins and the project's Project
   Manager can remove any comment.
7. **Given** a project the Member does not belong to, **When** they request any of its tasks,
   **Then** they receive "not found" and no project data is revealed.
8. **Given** a Member of WEB, **When** they request WEB's tasks, **Then** they see every
   non-archived task in WEB, including other teams' tasks, but can change only those assigned
   to them.
9. **Given** a comment that mentions users, **When** it is posted, **Then** each mentioned user who
   can see the task receives one "you were mentioned" notification (instead of the normal comment
   notification), mentions of users outside the project notify no one, and an edit notifies only
   users newly mentioned by it.

---

### User Story 5 - Log time against tasks (Priority: P2)

Users record time spent on tasks they are allowed to work on, view their own time logs, and
correct their own entries within a correction window. Managers see time for their scope; task
and project effort totals are calculated from the logs.

**Why this priority**: Time tracking is an MVP requirement for effort reporting, but tasks must
exist first and the tracker is usable without it.

**Independent Test**: As a Member, log 90 minutes on an assigned task, confirm it appears in "my
time" and in the task's logged effort; confirm zero/over-limit durations, future dates and
logging on an inaccessible task are refused, and that another user cannot edit the entry.

**Acceptance Scenarios**:

1. **Given** a task the user may work on, **When** they log 90 minutes for today with a note,
   **Then** the entry is saved and the task's logged effort increases by 90 minutes.
2. **Given** any user, **When** they log 0 minutes, more than 24 hours, or a future work date,
   **Then** the entry is refused with the field named.
3. **Given** a task the user cannot access, **When** they try to log time on it, **Then** the
   request is refused.
4. **Given** the user's own entry less than 7 days old, **When** they edit or delete it, **Then**
   the change succeeds and is recorded in the audit trail; older entries can be corrected only by
   an Admin.
5. **Given** another user's entry, **When** a non-Admin tries to edit or delete it, **Then** the
   request is refused.
6. **Given** a Project Manager or Team Leader, **When** they view time logs, **Then** they see
   entries for tasks in their project or team scope only; an Admin sees all.

---

### User Story 6 - Stay informed through notifications and email (Priority: P2)

Users receive in-app notifications for events that concern them and transactional emails for
task assignment, reassignment and password reset. They can see an unread count, list their
notifications, open the related item, and mark notifications read.

**Why this priority**: Notifications make assignments and changes visible without users
checking constantly; the core workflow still functions without them.

**Independent Test**: Assign a task to a user, then as that user confirm the unread count is 1,
the notification links to the task, marking it read sets the count to 0, and an assignment
email was delivered (or recorded as pending with retry after a delivery failure).

**Acceptance Scenarios**:

1. **Given** a task assignment, reassignment, self-assignment, status change, due-date change,
   new comment, mention in a comment, project/team membership change, or project put On Hold/Resolved/Closed, **When**
   it happens, **Then** each affected user (not the actor) receives one in-app notification.
2. **Given** unread notifications, **When** the user opens the notification list, **Then** they
   see newest first, a page at a time, with an unread count.
3. **Given** a notification, **When** the user marks it read (or marks all read), **Then** the
   unread count updates accordingly.
4. **Given** a task assignment, **When** it is saved, **Then** an email with the project, task,
   due date and a link is sent without delaying the user's action; a transient delivery failure
   is retried and the delivery status is recorded.
5. **Given** a task due within 24 hours or overdue and not Resolved/Closed, **When** the daily
   reminder runs, **Then** the assignee receives one reminder notification per task per day.
6. **Given** an Admin, **When** they disable a non-essential email category, **Then** those
   emails stop; assignment and password-reset emails cannot be disabled.
7. **Given** a signed-in user with the app open, **When** a notification is stored for them,
   **Then** it is pushed to every open session of theirs as soon as the change is committed,
   without a refresh; a missed push is recovered from the notification list.
8. **Given** a user who last used the site in Arabic, **When** someone else triggers an email to
   them, **Then** it is written in Arabic (using their Arabic name when set); **When** they trigger
   an email themselves while the site is in English, **Then** it is written in English; every
   notification carries the values needed to show it in either language.

---

### User Story 7 - Manage my account and profile (Priority: P2)

Users edit their own profile, change their password, and recover access through a
forgot-password email. Repeated failed sign-ins lock the account temporarily.

**Why this priority**: Required for real use (forgot password is in the MVP), but Admins can
manage accounts in the meantime.

**Independent Test**: Request a password reset for an existing and a non-existing email and
confirm identical responses; use the emailed link to set a new password, confirm the link cannot
be reused or used after it expires, and that the profile edit changes only the user's own data.

**Acceptance Scenarios**:

1. **Given** any email address, **When** forgot-password is submitted, **Then** the response is
   the same whether or not an account exists; an eligible account receives a reset link.
2. **Given** a reset link, **When** it is used within 60 minutes, **Then** the password is
   changed; using it again or after expiry is refused.
3. **Given** a signed-in user, **When** they request a password change with the correct current
   password, **Then** a 6-digit security code is emailed to them (a wrong current password is
   refused); **When** they then send the current password, a valid new password and that code
   within 5 minutes, **Then** the password is changed. A wrong, used or expired code is refused,
   5 wrong codes discard it, and a newer request replaces the earlier code (amended 2026-12-09).
4. **Given** 5 consecutive failed sign-ins, **When** the user tries again within 15 minutes,
   **Then** sign-in is refused even with the correct password.
5. **Given** a signed-in user, **When** they update their first, last or display name, optional
   Arabic first and last name, phone, job title, preferred language (English or Arabic) or
   notification preferences, **Then** the changes are saved; they cannot change their own role or
   account status.
6. **Given** a user changing their email address, **When** they submit it, **Then** the new
   address becomes the sign-in email only after it is confirmed via a link sent to it.
7. **Given** a profile photo upload, **When** the file name does not end in .png, .jpg, .jpeg or
   .webp (any case), the content is not a PNG, JPEG or WebP image, the content does not match the
   extension, the file is empty, or it exceeds 2 MB, **Then** it is refused with a message naming
   the problem.
8. **Given** an Admin creates an account, **When** it is saved, **Then** the new user receives an
   invitation email with a single-use link valid for 72 hours to set their password, which also
   confirms their email, and an Admin can resend an expired invitation.
9. **Given** a visitor registers with first name, last name and email, **When** they submit,
   **Then** the response is the same whether or not the email is already registered, a new
   account gets the Member role, and an activation email arrives whose link opens an activation
   page; **When** they set a valid password there, **Then** the account is activated, they are
   sent to the sign-in page and can sign in; the link works once and expires after 72 hours.
10. **Given** a signed-in user, **When** they switch the site's language (or sign in with the site
    in a language), **Then** that language is remembered on their account and used for emails sent
    to them while they are away; an unsupported language is refused.

---

### User Story 8 - Role-aware dashboard (Priority: P3)

Each user sees a dashboard with summary cards and charts covering only the data they may access:
system-wide for Admins, managed projects (plus their own tasks) for Project Managers, their
teams' tasks (plus their own) for Team Leaders, and personal work for Members. Every role also
gets a personal panel with their own upcoming deadlines and logged time.

**Why this priority**: Valuable for oversight, but it summarizes data produced by Stories 1–5.

**Independent Test**: With seeded data across two projects, confirm the Admin's totals cover
both, a Project Manager's totals cover only their project, and a Member sees only personal
tasks, deadlines and time; confirm filters narrow every card and chart consistently.

**Acceptance Scenarios**:

1. **Given** an Admin, **When** they open the dashboard, **Then** they see counts of projects
   (total, New, Active, Resolved, Closed) and tasks (total, New, To Do, Active, Resolved, Closed,
   overdue, assigned to me) across all non-archived projects.
2. **Given** a Project Manager, **When** they open the dashboard, **Then** every number and chart
   reflects only the projects they manage plus tasks assigned to them in other projects (and the
   projects they work on).
3. **Given** a Member, **When** they open the dashboard, **Then** they see their own tasks,
   upcoming deadlines, recent activity and logged time only.
4. **Given** any user, **When** they view charts, **Then** they see projects by status, tasks by
   status, tasks by priority, workload by member, estimated vs. logged effort, and overdue tasks
   by project, all within their scope.
5. **Given** filters for date range, project, team, assignee, status and priority, **When**
   applied, **Then** all cards and charts update consistently.
6. **Given** any card or chart that counts tasks by status, **When** it is shown, **Then** each of
   the five statuses is counted separately in workflow order (New, To Do, Active, Resolved,
   Closed); there is no grouping and no separate Blocked count.
7. **Given** any role, **When** they open the dashboard, **Then** the upcoming deadlines list shows
   their own open tasks due in the next 7 days and the logged-time figure shows only time they
   logged themselves in the date range.

---

### Edge Cases

- A Project Manager is deactivated while managing projects: projects keep the reference, and an
  Admin must assign a new manager before any of those projects can be made Active again.
- A project cannot become Active without a Project Manager.
- Closing a project with open (not Resolved/Closed) tasks is refused unless an Admin overrides.
- A project with tasks, time logs or audit history cannot be deleted, only archived; archived
  projects are read-only and excluded from dashboard totals.
- A Team Leader removed from the project: the team keeps no leader until a new one is assigned.
- A user removed from a project keeps their historical tasks, comments and time logs.
- A user removed from a team is removed from the project too (except the project's own Project
  Manager, who only leaves the team); the removal is refused while they have open assigned tasks
  in the project unless the caller chooses to unassign them.
- A user already on one team of a project cannot join or lead a second team of that project until
  they leave the first.
- Tasks or history recorded under a retired status (In Review, Blocked, Reopened) are shown as
  Active after the upgrade; a history entry that would read Active → Active is dropped.
- A real-time push that fails or finds no open session is ignored; the stored notification is
  still listed and counted as unread.
- Two users edit the same task or project at the same time: the second save is refused with a
  conflict message instead of silently overwriting.
- Requests for resources outside the user's scope return "not found" rather than revealing that
  the resource exists.
- Unauthenticated requests to any protected function are refused.
- Email delivery is down: business actions still succeed; emails are queued and retried.
- Dates are stored and calculated in UTC; "overdue" and "today" use UTC calendar dates and
  clients localize for display.

## Requirements *(mandatory)*

### Functional Requirements

**Accounts, roles and access**

- **FR-001**: System MUST support four roles — Admin, Project Manager, Team Leader, Member — with
  each user holding exactly one system role.
- **FR-002**: System MUST provide an initial Admin account configured at installation.
- **FR-003**: Only Admins MUST be able to create users, change roles, and deactivate/reactivate
  accounts; the last active Admin cannot be deactivated or demoted.
- **FR-004**: Accounts MUST be created either by an Admin (invitation, any role) or by public
  self-registration (Member role only). Either way the user activates the account by setting a
  password through a single-use link valid for 72 hours that opens an activation page; after
  activation the user is sent to the sign-in page. Registration MUST NOT reveal whether an email
  is already registered; registering again with an unactivated email sends a fresh link.
- **FR-005**: Only active users MUST be able to sign in; sign-in failures MUST NOT reveal whether
  an email exists.
- **FR-006**: System MUST lock sign-in for 15 minutes after 5 consecutive failures and limit the
  rate of sign-in and password-reset requests.
- **FR-007**: System MUST provide forgot-password via a single-use reset link valid for 60
  minutes, change-password (two-step since 2026-12-09, FR-043), and email confirmation for email
  changes.
- **FR-008**: Every protected operation MUST be authorized on the server by role, by project/team
  membership, and by record ownership; where a role permission and a resource rule conflict,
  the more restrictive rule applies (README §3.2 matrix is the baseline).
- **FR-009**: Users MUST be able to edit their own profile fields (first/last/display name,
  optional Arabic first/last name, phone, photo, job title, preferred language — `en` or `ar`,
  regional tags such as `ar-EG` normalized — and notification preferences). A profile photo MUST have a
  .png, .jpg, .jpeg or .webp file name (any case), content whose signature is that image type,
  be non-empty and be at most 2 MB.

**Projects and teams**

- **FR-010**: Only Admins MUST be able to create projects, with name, unique key
  (case-insensitive), description, start date, target end date, priority (Low, Medium, High,
  Critical) and Project Manager.
- **FR-011**: Projects MUST have status New, Active, On Hold, Resolved, Closed or Archived; a
  project MUST have a Project Manager to become Active, and MUST NOT be Closed while it has open
  tasks unless an Admin overrides.
- **FR-012**: Project Managers MUST be able to view and edit permitted details of, and manage
  members and teams of, only their assigned projects.
- **FR-013**: Projects with tasks, time logs or audit history MUST NOT be deleted; they are
  archived.
- **FR-014**: A project MUST be able to contain multiple teams; each team belongs to one project
  and has at most one Team Leader, who must be an active user with the Team Leader role and
  becomes a project member (joining the project if needed) and a member of that team.
- **FR-015**: Only project members MUST be able to join a project's teams; when an Admin or the
  project's Project Manager adds an active user from outside the project, that user joins the
  project in the same action, while Team Leaders may add only existing project members to their own
  team. Duplicate project or team membership MUST be refused. A user may belong to multiple
  projects but to at most one non-archived team per project.
- **FR-016**: Removing a user from a project MUST keep their history and MUST require handling
  of their open assigned tasks (reassign or explicitly unassign). Removing a user from a team MUST
  be limited to Admins and the project's Project Manager and MUST also remove them from the project
  under the same open-task rule, except for the project's own Project Manager, who only leaves the
  team.

**Tasks**

- **FR-017**: Each task MUST belong to exactly one project and optionally one team, with a key
  unique within the system (project key + sequence number), title, description, priority, start
  date, due date, estimated effort, labels, reporter, at most one assignee, and an "open for
  self-assignment" flag.
- **FR-018**: Admins, the project's Project Manager, and Team Leaders (within their team) MUST be
  able to create, edit and archive tasks; Members MUST NOT.
- **FR-019**: A task assignee MUST be an active user who is (or, when assigned by an Admin or the
  project's Project Manager, becomes in the same action) an active member of the task's project;
  Team Leaders MUST only assign to members of their own team.
- **FR-020**: Members MUST be able to self-assign only unassigned tasks open for self-assignment
  in projects they belong to; concurrent self-assignment MUST result in exactly one assignee.
- **FR-021**: Task statuses MUST be fixed: New, To Do, Active, Resolved, Closed, with transitions
  New → To Do/Active; To Do → Active; Active → To Do/Resolved; Resolved → Closed/Active (reopen);
  Closed → Active (reopen). Closed MUST require Resolved first, unless overridden by an Admin or
  the project's Project Manager. Members MAY change status only on tasks assigned to them. Open
  statuses are New, To Do and Active.
- **FR-022**: Every status change MUST be stored in task history (old, new, who, when, optional
  note); reopening MUST clear the resolution date and preserve earlier resolution history.
- **FR-023**: Task lists MUST support paging, filtering (team, assignee, status, priority, due
  date range), sorting, and search by title or key.
- **FR-024**: Every active project member MUST be able to see all non-archived tasks of that
  project (and their comments and history); non-members MUST NOT see any of them.
- **FR-025**: Users who can see a task MUST be able to comment; authors may edit/delete own
  comments within 15 minutes; Admins and the project's Project Manager may remove any comment.

**Time tracking**

- **FR-026**: Users MUST be able to log time (work date, duration in whole minutes, note) on tasks
  they can access; duration MUST be 1–1,440 minutes; work date MUST NOT be in the future.
- **FR-027**: Logged effort for tasks and projects MUST be calculated from time logs, never
  entered directly.
- **FR-028**: Users MUST be able to edit/delete their own entries within 7 days; Admins may
  correct any entry; every edit/delete MUST be audited.
- **FR-029**: Project Managers and Team Leaders MUST see time logs for their scope; Admins see
  all; Members see their own.

**Notifications and email**

- **FR-030**: System MUST create in-app notifications for the events in Story 6 scenario 1 and for
  due-soon/overdue tasks (at most once per task per day), never notifying the actor. New-comment
  recipients are the assignee, the reporter, the Team Leader of the task's team and the Team
  Leaders of the commenter's teams in the project; a recipient who is also mentioned gets only the
  mention notification (FR-042).
- **FR-031**: Users MUST be able to list notifications (paged, newest first), see an unread
  count, open the related item, and mark one or all as read.
- **FR-032**: System MUST send emails for task assignment, task reassignment (new assignee),
  password reset and password-change security codes, without delaying the triggering action, retrying transient failures and
  recording delivery status.
- **FR-033**: Admins MUST be able to enable/disable non-essential email categories; assignment,
  password-reset and password-change-code emails are always on. Users MUST be able to set their own notification
  preferences for non-essential categories.
- **FR-034**: Emails, logs and notifications MUST NOT contain passwords, reset tokens or
  password-change codes (the reset link and the code are sent only in their own email, and are
  cleared from the outbox once sent).

**Dashboard and audit**

- **FR-035**: System MUST provide role-scoped dashboards with the summary cards and charts in
  Story 8, counting each task status separately (Story 8 scenario 6), excluding archived records,
  and supporting date range, project, team, assignee, status and priority filters. Every role's
  summary MUST include the caller's own upcoming deadlines and own logged time (Story 8 scenario 7).
- **FR-036**: System MUST keep an audit trail (actor, action, record, time, changed values) for
  administrative actions, role/status changes, project status changes, membership changes and
  time-log corrections, visible to Admins.
- **FR-037**: Concurrent edits to the same project or task MUST be detected, and the later save
  refused with a conflict message.
- **FR-038**: Every capability in this spec MUST be available through a documented programmatic
  interface for client applications, with consistent error responses; user-facing screens are
  out of scope. Dashboard "charts" are delivered as chart-ready aggregated data (labels and
  values), computed by the service rather than by clients.

**Post-MVP amendments (2026-12-06/07)**

- **FR-039**: System MUST push each stored in-app notification in real time to the recipient's
  open authenticated sessions only after the triggering change is committed; push failures MUST
  NOT fail the business action, and the stored notification remains the source of truth.
- **FR-040**: Admins and Project Managers MUST be able to list the users they can pick as
  assignees or team members (active, non-Admin users, with their role).
- **FR-041**: System MUST let an authenticated real-time connection watch a task it is allowed to
  see (refusing unknown or unauthorized tasks) and MUST tell every watcher, right after the change
  is committed, when a comment on that task is added, edited or deleted. The message MUST carry only
  the task id, never comment content.

**Post-MVP amendments (2026-12-08/09)**

- **FR-042**: Comments MUST support mentions written as `@[Display Name](userId)`. Each mentioned
  user who can see the task (active, and an active project member or the project's Project Manager)
  MUST receive one `TaskMentioned` notification; mentions of anyone else MUST be ignored; an edit
  MUST notify only users newly mentioned by it; notification text MUST show mentions as
  `@Display Name`.
- **FR-043**: Changing a password MUST take two steps: (1) the current password is checked and a
  6-digit security code is emailed; (2) the current password, new password and code are sent. The
  code MUST be valid for 5 minutes, single use, replaced by a newer request, discarded after 5 wrong
  guesses, stored only as a hash, and purged once expired, used or locked. Both steps are rate
  limited.
- **FR-044**: System MUST support English and Arabic for what it writes: users MAY have an Arabic
  first/last name; the user's language MUST be remembered at registration, sign-in and on an
  explicit switch (`PUT /api/users/me/language`); each email MUST be written in the current site
  language when the recipient is acting or the request is anonymous, otherwise in the recipient's
  remembered language (default English), using the Arabic name in Arabic emails when set; each
  notification MUST carry, next to its English title and message, a `data` map of the values needed
  to render it in either language.
- **FR-045**: A task's start or due date that is set on create, or changed on edit, MUST NOT be
  before today (UTC); an unchanged past date MUST stay valid; filters MAY use past dates.

### Key Entities

- **User**: A person with one system role, profile details (including an optional Arabic name),
  remembered language, active/inactive status, notification preferences.
- **Password Change Code**: A hashed, single-use 6-digit code emailed before a password change;
  expiry, failed-attempt count, used time.
- **Project**: Unique key, name, dates, status, priority, Project Manager, creator, archived flag.
- **Project Membership**: Links a user to a project, with who added them and when; active flag.
- **Team**: Belongs to one project; name, description, optional Team Leader, archived flag.
- **Team Membership**: Links a project member to a team; unique per team, and at most one active
  non-archived team per user per project.
- **Task**: Belongs to one project, optional team; key, title, status (New, To Do, Active,
  Resolved, Closed), priority, dates,
  estimate, assignee, reporter, labels, self-assignment flag, archived flag.
- **Task Status History**: Old/new status, who, when, optional note.
- **Comment**: Text on a task with author and timestamps; soft-deletable.
- **Time Log**: User, task, work date, minutes, note; soft-deletable, audited.
- **Notification**: Recipient, type, title, message (English copy), localization data, related
  item, created time, read time.
- **Email Message**: Recipient, template, language, content data, delivery status, retry count,
  last error.
- **Audit Entry**: Actor, action, record type and id, old/new values, time.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From a fresh installation, an Admin and Project Manager can set up a project with a
  manager, one team and three members in 10 or fewer requests, each answered in under 1 second.
- **SC-002**: A manager can create and assign a task in under 1 minute, and the assignee sees the
  in-app notification within 1 minute and receives the email within 5 minutes.
- **SC-003**: 100% of the README §13 security scenarios (Member cannot see another project's task,
  Team Leader cannot assign outside team, manager cannot modify an unassigned project, user cannot
  edit another's profile or time log, non-Admin cannot create a project, unauthenticated access
  refused) are refused in automated tests.
- **SC-004**: Dashboard numbers match a manual count of the same scoped data in 100% of tested
  cases, and every dashboard view loads in under 2 seconds with 50 projects and 10,000 tasks.
- **SC-005**: Task lists, notification lists and time logs return a page in under 1 second with
  10,000 tasks.
- **SC-006**: Forgot-password responses are indistinguishable for existing and non-existing
  emails, and 100% of reused or expired reset links are refused.
- **SC-007**: When email delivery is unavailable, 100% of business actions still succeed and all
  queued emails are delivered after delivery recovers.
- **SC-008**: Each user story's acceptance scenarios are covered by automated tests that pass for
  every relevant role.

## Assumptions

- Delivery is service-only (see Clarifications); "sees", "opens" and "views" in the stories mean
  a client application retrieves that data. README Definition-of-Done items about frontend
  loading/empty states and responsive layouts apply to the later UI feature.
- Source of truth is `README.md`; this spec covers its §15 MVP. Deferred: file attachments, task
  links/subtasks, recurring tasks, Gantt charts, Kanban customization, custom/configurable
  workflows, real-time chat, multi-factor authentication, advanced automation, and IP-address
  capture in audit records.
- One assignee per task and fixed task statuses (README §17 recommended defaults).
- Users can belong to multiple projects (README §17 Q3) but, since 2026-12-07, to at most one
  team per project (supersedes the original README §17 Q4 default of multiple teams).
- Notifications are stored and also pushed in real time to open sessions (since 2026-12-06;
  originally deferred per README §17 Q9); clients still load the list on start or reconnect.
- Correction windows and limits are fixed defaults for the MVP: comment edit 15 minutes, time-log
  correction 7 days, max 1,440 minutes per entry, reset link 60 minutes, lockout 5 attempts / 15
  minutes, profile photo ≤ 2 MB (.png/.jpg/.jpeg/.webp name with matching PNG, JPEG or WebP
  content).
- Admins see every project regardless of membership; "not found" is returned for out-of-scope
  resources to avoid revealing their existence.
- The email provider, hosting environment and specific technologies (README §1.2, §8, §17 Q2,
  Q8, Q10) are planning decisions, not specification decisions. The README names both SQLite
  (§1.2, §6.3) and SQL Server (§17 recommendation); SQLite is assumed as the explicitly stated
  storage choice.
- Data retention: notifications older than 180 days may be cleaned up; audit entries and time
  logs are retained indefinitely for the MVP; password-change codes are deleted within about a
  minute of expiring or being used.
- Languages (since 2026-12-09): English (default) and Arabic. The service sends error messages
  (Problem Details) in English only; clients translate them. Notifications created before
  2026-12-09 have no localization data and are shown in English.
- Multi-factor sign-in is still deferred; the emailed password-change code protects only the
  password change, not sign-in.
