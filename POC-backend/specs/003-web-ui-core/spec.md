# Feature Specification: Project Tracker Web UI — Core Slice

**Feature Branch**: `003-web-ui-core`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "Project Tracker Web UI — core slice. Build the first user-facing web
screens for the Project Tracker product in the existing web front-end project, consuming the
existing Project Tracker service (spec 002). Replace the template demo pages with real screens.
Core slice: authentication (sign-in, self-registration, activation, accept invitation, forgot and
reset password, sign-out, session continuity), role-aware dashboard, projects, tasks, and time
logs. Out of scope: user administration, team management, notifications inbox, profile, admin
email settings, audit log. Every screen has loading, empty and error states,
field-level validation messages, friendly 403/404 messages, responsive layout and light/dark
mode; the UI shows only actions the signed-in role can perform but relies on the service for
enforcement."

## Context

Spec 002 (Project Tracker MVP) delivered every MVP capability as a service with a documented
programmatic interface and explicitly deferred user-facing screens to "a later UI feature". This
is that feature, first slice. It adds **no new business capability**: every rule (roles, scopes,
workflows, limits, correction windows) is the one already defined and enforced by spec 002. The
UI presents those capabilities, guides users toward valid input, and reports the service's
decisions clearly.

The existing web front-end currently shows a third-party dashboard template with sample data
(sales charts, an NFT marketplace, demo tables and a demo profile). All of that sample content is
replaced; none of it remains reachable.

## Clarifications

### Session 2026-12-05

- Q: How should step 3 be run, and what should the first pass cover? → A: Through the Spec Kit
  flow (this spec, then plan, tasks, implement), covering the core slice: authentication,
  dashboard, projects, tasks and time logs. User and team administration, notifications,
  profile and admin settings are a second pass.
- Q: Which languages must the UI support? → A: Arabic and English. The user picks the language
  in the app; Arabic pages are laid out right-to-left and English pages left-to-right. This
  supersedes the earlier "English, left-to-right only" assumption.
- Q: Any technology constraints from the user? → A: Yes. A specific server-state library is
  used for all service integration, and a specific client-state library for UI state. Both are
  recorded in plan.md; this spec stays technology-agnostic.
- Correction during planning: archiving a project is Admin-only (spec 002 contract); FR-012 and
  Story 2 updated accordingly.

### Session 2026-12-07

Amendments after the core slice shipped; they record what the UI does today. User administration
(`/admin/users`) and the profile page (`/profile`) were also added after the core slice; they are
listed in contracts/ui-routes.md and are not re-specified here beyond the photo rules (FR-047).

- Q: Is team management still out of scope? → A: No. A project's Teams tab lists its teams, and a
  team page (`/teams/<id>`) shows the team's details and its members with their workload. Admins
  and the project's Project Manager create, edit and archive teams; Admins, the Project Manager and
  the team's own leader add members; only Admins and the Project Manager remove them (User Story 8,
  FR-041–FR-043).
- Q: Who can be picked as an assignee or a new team member? → A: Admins and the project's Project
  Manager can pick any active user who is not an Admin, even someone outside the project (the
  service then adds that person to the project). Team Leaders can pick only the members of their
  own team. Admins are never offered. A person is on at most one team per project, so people
  already on another team of the project are not offered as team members or team leaders.
- Q: What does removing a team member do? → A: It also removes that person from the project (a
  Project Manager who is removed from a team only leaves the team, because they still manage the
  project). If the person still has open tasks in the project, the service refuses and returns
  the list of those tasks. The dialog shows that list and offers "Unassign tasks and remove",
  which repeats the removal and unassigns those tasks.
- Q: Are notifications in scope? → A: Yes, in the app header: a notification bell with a live
  unread badge and a panel with the newest notifications (mark one or all as read, open the
  related page). New notifications arrive in real time over one connection per browser tab, show
  a short message, and refresh the related screens. If the real-time connection cannot start, the
  app keeps working, retries quietly in the background and never shows a connection error on the
  page (User Story 9, FR-044–FR-045).
- Q: How many task statuses are there now? → A: Five, in this workflow order: New, To do, Active,
  Resolved, Closed. In Progress, In Review, Blocked and Reopened no longer exist; existing tasks in
  those statuses became Active. Allowed moves: New → To do or Active; To do → Active; Active → To do
  or Resolved; Resolved → Closed, or back to Active (reopen); Closed → Active (reopen). Admins and
  the project's Project Manager may still close a task from any other status as an override. The
  dashboard and the project page no longer group statuses or show Blocked separately.
- Q: How do statuses look? → A: Each status has one colour and one icon used everywhere (badges,
  the status distribution bar and the "Tasks by status" chart): New violet, To do orange, Active
  blue, Resolved green, Closed magenta, with separate light and dark shades checked for contrast
  and colour-blind separation. Project statuses with the same name look the same; On hold is amber
  and Archived gray. A status is always shown with its icon and name, never by colour alone.
- Q: What does the dashboard show now? → A: The "tasks created vs. completed over time" chart is
  removed. Every role, not only Members, also sees their own open tasks due in the next 7 days and
  the time they logged in the range. The Tasks card and the project page show how tasks split
  across the five statuses as one bar with a legend of counts and shares. Every chart names what
  each axis measures, and "Tasks by status" and "Projects by status" paint each bar in its status
  colour.
- Q: How does the status-change dialog behave? → A: For both tasks and projects, the dialog opens
  with the current status pre-selected and labelled "<Status> (current)"; Save stays disabled until
  a different status is chosen.
- Q: How are unexpected errors shown? → A: An unexpected error while rendering a page never shows
  raw error text. Signed-in pages show a friendly "Something went wrong" message with "Try again"
  and "Go to the dashboard" inside the normal app shell; public pages show the same message; an
  error in the root layout itself shows a fixed bilingual fallback (FR-039).
- Q: How do lists page? → A: Every table (projects, project tasks, my tasks, available tasks, my
  time, users, team members) uses the same table component, and the paged lists use the same
  pager: 10 rows per page, "Page X of Y", Previous/Next and numbered page links (hidden on small
  screens), and no pager when everything fits on one page. A team's member table is not paged. On
  small screens tables scroll horizontally instead of turning into cards (FR-040).
- Q: What photos can a user upload? → A: PNG, JPG/JPEG or WebP (`.png`, `.jpg`, `.jpeg`, `.webp`),
  up to 2 MB, validated by the service only (decided later on 2026-12-07; supersedes an earlier
  client-side check). The file picker opens on those types as a hint, every chosen file is
  uploaded, and when the service refuses one its reason is shown (FR-047).
- Q: Should comments appear live? → A: Yes. While a task page is open, comments added, edited or
  deleted by anyone (or by the same user in another tab) appear without reloading. The page watches
  the task over the notification connection and refetches the thread when told it changed; after a
  reconnect it watches again and refetches to catch up (FR-048).
- Correction: these amendments needed service changes (an assignable-users list, the team-member
  removal rules, the five-status workflow, removal of the over-time chart, the role-wide personal
  dashboard panel and the notification hub). They were made in the service under spec 002; the
  "No backend changes" assumption below applies to the core slice only.

### Session 2026-12-08/09

Amendments recorded from the implemented UI; the service side is in spec 002 (Clarifications
session 2026-12-08/09, FR-042–FR-045).

- Q: Can a task be planned in the past? → A: No. On the new-task form a start or due date before
  today (UTC) is refused next to the field. On the edit form only a changed date is checked, so a
  task whose dates have already passed can still be edited. Filters still accept past dates
  (FR-050).
- Q: What does an avatar show without a photo? → A: The first letters of the person's first and
  last name; if those are missing, the first letters of the first two words of the display name
  (FR-053).
- Q: How does a password change work on the profile page? → A: In two steps. The user enters the
  current password and the new password twice; the app checks the rules, the service checks the
  current password and emails a 6-digit code. The page then asks for the code, shows how long it
  stays valid (5 minutes), and offers "Resend code" and "Cancel". After the change the app signs
  in again with the new password so this device stays signed in; other devices are signed out.
  Password fields have a show/hide button (FR-051).
- Q: Can people be mentioned in comments? → A: Yes. Typing `@` in the comment box suggests the
  project's active members and its manager (not yourself); arrow keys and Enter pick one. The box
  shows `@Name`; saved comments show each mention as a highlighted chip. The mentioned people get a
  "you were mentioned" notification (FR-049).
- Q: Is the chosen language saved to the account? → A: Yes (supersedes "per-browser choice only").
  Switching language while signed in, signing in, and saving the preferred language on the profile
  page all tell the service which language the user uses, so emails reach them in that language.
  Saving a different preferred language on the profile also switches the site to it (FR-052).
- Q: In which language are notifications shown? → A: In the site's language. The bell and the
  pop-up messages build each notification's sentence from the values the service sends with it
  (task key, names — the Arabic name in Arabic when the person has one —, statuses translated,
  dates formatted). Older notifications without those values are shown in English as sent (FR-052).
- Q: Can users enter an Arabic name? → A: Yes, an optional Arabic first and last name on the
  profile page, typed right-to-left; it is used in Arabic emails and notifications (FR-053).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in and stay signed in (Priority: P1)

A user opens the web app, signs in with email and password, lands on their home page and moves
around the app without being asked to sign in again while their session is valid. They can sign
out at any time. When the session can no longer be renewed, they are returned to the sign-in
page and, after signing in again, to the page they were on.

**Why this priority**: Every other screen is behind sign-in; nothing can be demonstrated without
it.

**Independent Test**: Sign in as the initial Admin and as a Member, navigate between pages for
longer than one access period without re-entering credentials, sign out and confirm protected
pages now redirect to sign-in; enter a wrong password and confirm a generic message.

**Acceptance Scenarios**:

1. **Given** an active account, **When** the user signs in with the correct email and password,
   **Then** they reach the home page and see their name and role in the app header.
2. **Given** any wrong email, wrong password, inactive or locked account, **When** the user signs
   in, **Then** the same generic "email or password is incorrect" message is shown and no detail
   reveals which part was wrong.
3. **Given** a signed-in user whose short-lived access has expired but whose session is still
   renewable, **When** they open another page or submit a form, **Then** the action completes
   without asking them to sign in.
4. **Given** a session that can no longer be renewed (signed out elsewhere, deactivated, expired),
   **When** the user acts, **Then** they are taken to sign-in with a "your session has ended"
   message, and after signing in they return to the page they were on.
5. **Given** a signed-in user, **When** they choose Sign out, **Then** the session ends on the
   service, they see the sign-in page, and the browser back button does not reveal protected
   data.
6. **Given** a visitor who is not signed in, **When** they open any protected address (including
   a link from an email, such as a task link), **Then** they are asked to sign in and then taken
   to that address.
7. **Given** a user submitting the sign-in form, **When** the request is in progress, **Then** the
   submit button is disabled and shows progress so the form cannot be sent twice.

---

### User Story 2 - Browse and manage projects (Priority: P1)

Users see the projects they are allowed to see, with key, name, status, priority, manager and
dates, and open a project to see its details, members, effort (estimated vs. logged) and time
summary. Admins create projects; Admins and the project's Project Manager change a project's
status; only Admins archive it.

**Why this priority**: Projects are the entry point to all task and time work; the Admin's first
job after sign-in is to create one.

**Independent Test**: As Admin, create project "WEB" with a Project Manager, see it in the list,
open it, move it to Active; as that Project Manager, see only WEB; as a Member of another project,
confirm WEB is not listed and its address shows "not found".

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they open Projects, **Then** they see only the projects
   the service returns for them, a page at a time, with search by name or key and a status
   filter.
2. **Given** an Admin, **When** they open "New project", fill name, key, description, start date,
   target end date, priority and Project Manager (chosen from active users), and save, **Then**
   the project is created with status New and they are taken to its detail page.
3. **Given** an Admin entering a key that already exists (in any letter case), **When** they
   save, **Then** the form stays open with an error shown next to the key field.
4. **Given** a Project Manager, Team Leader or Member, **When** they view Projects, **Then** no
   "New project" action is shown.
5. **Given** a project detail page, **When** it loads, **Then** it shows status, priority, dates,
   manager, member list, estimated vs. logged effort, how the project's tasks split across the
   five task statuses (with the overdue count), its teams (Teams tab), and the time summary by
   task and by user when the viewer is allowed to see it.
6. **Given** an Admin or the project's Project Manager, **When** they open the status dialog,
   **Then** the current status is pre-selected as "<Status> (current)" and Save stays disabled
   until another allowed status is chosen; **When** they change the project status
   (for example New → Active), or an Admin archives it, **Then** the change is saved and shown; when the
   service refuses (no manager to become Active, closing with open tasks without override,
   stale version), the reason is shown and the page reflects the current state.
7. **Given** an archived project, **When** it is opened, **Then** it is clearly marked archived
   and no edit actions are offered.
8. **Given** a project the viewer cannot access, **When** its address is opened directly,
   **Then** a friendly "not found" page is shown with a link back to Projects.

---

### User Story 3 - Create, assign and progress tasks (Priority: P1)

Within a project, users see its task list with filters, sorting and search, open a task to see
all its details, comments and history, and — according to their role — create and edit tasks,
assign them, and move them through the status workflow. Users who can see a task can comment on
it.

**Why this priority**: Tasks are the core work item; this story makes the tracker usable from the
browser.

**Independent Test**: As a Project Manager, create task "Login page" in WEB, assign it to a
member, move it New → Active → Resolved → Closed and add a comment; confirm the history shows
each step. As a Member, confirm no create/edit actions appear and status can be changed only on
own tasks. Edit the same task in two browser windows and confirm the second save reports a
conflict.

**Acceptance Scenarios**:

1. **Given** a project the user can see, **When** they open its Tasks tab, **Then** they see the
   project's non-archived tasks a page at a time, with key, title, status, priority, assignee and
   due date, and can filter by team, assignee, status, priority and due-date range, sort, and
   search by title or key.
2. **Given** an Admin, the project's Project Manager, or a Team Leader, **When** they open "New
   task", fill the fields (title required; description, team, priority, start date, due date,
   estimate, labels, assignee, open for self-assignment), and save, **Then** the task is created
   with its key (e.g., "WEB-1") and they are taken to the task page.
3. **Given** a Member, **When** they view a project's tasks or a task page, **Then** no create,
   edit or archive actions are shown.
4. **Given** a task page, **When** it loads, **Then** it shows key, title, description, status,
   priority, team, assignee, reporter, dates, estimate vs. logged time, labels, the comment
   thread, and the status and assignment history.
5. **Given** a user allowed to change the task's status, **When** they open the status dialog,
   **Then** the current status is pre-selected as "<Status> (current)", only statuses the
   five-status workflow allows from it are offered (plus "Closed (override)" for Admins and the
   project's Project Manager), and Save stays disabled until a different status is chosen;
   **When** they save (with an optional note), **Then** the change is saved and the status and
   history update.
6. **Given** a user allowed to assign, **When** they choose an assignee, **Then** only eligible
   people are offered (for Admins and the project's Project Manager, any active user who is not
   an Admin, including people outside the project, who are added to it on save; for a Team
   Leader, members of their team), and the saved assignee is shown with a new
   assignment-history entry.
7. **Given** two people editing the same task, **When** the second one saves, **Then** they are
   told the task was changed by someone else, their input is kept, and they can reload the latest
   version before trying again.
8. **Given** a user who can see a task, **When** they add a comment, **Then** it appears in the
   thread with author and time; their own comments show edit and delete actions for 15 minutes
   after posting, and Admins and the project's Project Manager can delete any comment.
9. **Given** a task the user cannot access, **When** its address is opened (for example from an
   email link), **Then** a friendly "not found" page is shown.
10. **Given** the comment box, **When** the user types `@` and part of a name, **Then** matching
    project members are suggested; **When** one is picked and the comment saved, **Then** the
    mention shows as a chip in the thread and that person is notified (FR-049).
11. **Given** the new-task form, **When** a start or due date before today is entered, **Then** an
    error is shown next to that field and nothing is sent; **Given** the edit form of a task whose
    due date has passed, **When** only the title is changed, **Then** it saves (FR-050).

---

### User Story 4 - My work: my tasks and available tasks (Priority: P2)

Users see a personal list of tasks assigned to them across projects, and a list of unassigned
tasks open for self-assignment in their projects, which they can take with one action.

**Why this priority**: Lets members pull and track their own work without browsing every project,
but tasks can already be reached through projects (Story 3).

**Independent Test**: As a Member of WEB, open Available tasks, self-assign one, confirm it moves
to My tasks; with two browser sessions, self-assign the same task at the same moment and confirm
the second sees "this task is no longer available".

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they open My tasks, **Then** they see their assigned,
   non-archived tasks across projects with project, key, title, status, priority and due date,
   overdue tasks highlighted, a page at a time, filterable by status and project.
2. **Given** a Member, **When** they open Available tasks, **Then** they see unassigned tasks open
   for self-assignment in their projects, each with a "Take task" action.
3. **Given** an available task, **When** the user takes it, **Then** it is assigned to them,
   removed from Available tasks and shown in My tasks.
4. **Given** a task someone else took first, **When** the user tries to take it, **Then** they see
   "this task is no longer available" and the list refreshes.

---

### User Story 5 - Log and review my time (Priority: P2)

Users record time spent on a task from the task page, review their own time entries with totals
for a date range, and correct or delete their own entries while the correction window is open.

**Why this priority**: Time tracking is an MVP capability, but it depends on tasks being
reachable first.

**Independent Test**: As a Member, log 90 minutes today on an assigned task with a note; confirm
the task's logged time increases by 90 minutes and the entry appears in My time with the correct
total; confirm 0 minutes, more than 24 hours and a future date are refused next to the right
field; confirm an entry older than 7 days shows no edit or delete action.

**Acceptance Scenarios**:

1. **Given** a task the user can access, **When** they choose "Log time", enter a work date
   (default today), a duration and an optional note, and save, **Then** the entry is saved and the
   task's logged time updates without reloading the whole page.
2. **Given** the log-time form, **When** the duration is below 1 minute or above 24 hours, or the
   work date is in the future, **Then** the form shows the problem next to the field before
   sending, and any refusal from the service is also shown next to the named field.
3. **Given** the duration field, **When** the user enters time as hours and minutes (for example
   1 h 30 m), **Then** it is recorded as the equivalent whole minutes.
4. **Given** a signed-in user, **When** they open My time, **Then** they see their entries (date,
   project, task, duration, note) newest first, a page at a time, with the total for the shown
   date range, and can change the date range.
5. **Given** the user's own entry less than 7 days old, **When** they edit or delete it (delete
   asks for confirmation), **Then** the change is saved and totals update; entries outside the
   window show no edit or delete action.
6. **Given** a task page, **When** the viewer is allowed to see the task's time entries, **Then**
   the entries list shows who logged what and when.

---

### User Story 6 - Get into my account: register, activate, accept invitation, reset password (Priority: P2)

Visitors register for a Member account and activate it from the emailed link; people invited by
an Admin set their password from the invitation link; users who forgot their password request a
reset link and set a new password. The pages opened by those email links belong to the web app.

**Why this priority**: Required for real use, but the initial Admin can sign in and demonstrate
Stories 1–5 without it.

**Independent Test**: Register a new email, open the activation link, set a password, and sign
in; request a reset for an existing and a non-existing email and confirm identical messages; use
a reset link twice and confirm the second use is refused with a way to request a new link.

**Acceptance Scenarios**:

1. **Given** a visitor on the sign-in page, **When** they choose "Create account", enter first
   name, last name and email, and submit, **Then** they see "check your email for an activation
   link" — the same message whether or not the email was already registered.
2. **Given** a valid activation or invitation link, **When** it is opened, **Then** a "set your
   password" page shows the email it applies to; **When** the user enters a password meeting the
   rules (shown on the page) and confirms it, **Then** the account is activated and they are sent
   to sign-in with a success message.
3. **Given** an expired or already-used activation, invitation or reset link, **When** it is
   submitted, **Then** the page explains the link is no longer valid and offers the next step
   (register again, ask an Admin to resend the invitation, or request a new reset link).
4. **Given** the forgot-password page, **When** any email is submitted, **Then** the same
   confirmation message is shown whether or not an account exists.
5. **Given** a valid reset link, **When** the user sets a new password, **Then** they are sent to
   sign-in with a success message.
6. **Given** a password that does not meet the rules, or two entries that do not match, **When**
   the user submits, **Then** the problem is shown next to the password field and nothing is sent
   until it is fixed.

---

### User Story 7 - Role-aware dashboard (Priority: P3)

After sign-in, users land on a dashboard of summary cards and charts covering only the data they
may see: everything for Admins, their projects for Project Managers, their team/project scope for
Team Leaders, and their own work for Members. Filters narrow every card and chart together.

**Why this priority**: Valuable for oversight, but it summarizes data that Stories 2–5 already
make reachable.

**Independent Test**: With seeded data in two projects, sign in as Admin, a Project Manager of one
project and a Member, and confirm each dashboard's numbers match the service's figures for that
user; apply a project filter and confirm every card and chart changes together.

**Acceptance Scenarios**:

1. **Given** any signed-in user, **When** they open the dashboard, **Then** they see summary
   cards (projects by status, except in a Member's personal scope; tasks split across the five
   task statuses as one bar with counts and shares; overdue; assigned to me) and charts (projects
   by status, tasks by status, tasks by priority, workload by member, estimated vs. logged effort,
   overdue by project), each limited to their scope as returned by the service. Every chart names
   what each axis measures, and the status charts paint each bar in that status's colour.
2. **Given** any signed-in user, **When** they open the dashboard, **Then** they also see their
   own open tasks due in the next 7 days and the time they logged in the range. **Given** a
   Member, **Then** the charts are limited to tasks by status, tasks by priority and their logged
   time per day, and charts that do not apply to their scope are not shown as empty boxes.
3. **Given** filters for date range, project, team, assignee, status and priority, **When** the
   user applies them, **Then** all cards and charts update together and the active filters are
   visible and can be cleared.
4. **Given** a card or chart with no data in scope, **When** it is shown, **Then** it states that
   there is nothing to show yet instead of a blank chart.
5. **Given** a summary card such as "Overdue" or "Assigned to me", **When** the user selects it,
   **Then** they are taken to the matching task list.

---

### User Story 8 - Manage project teams (Priority: P2, added 2026-12-07)

Admins and the project's Project Manager organise a project's people into teams: they create,
edit and archive teams and choose a leader. Team members can be added by those managers or the
team's leader; removing a member also removes them from the project.

**Why this priority**: Team Leader scope (task creation, assignment, dashboard) depends on teams,
which previously had to be set up through the service.

**Independent Test**: As the Project Manager of WEB, open the Teams tab, create team "Frontend"
with a Team Leader, add a user who is not yet in the project and confirm they now appear as a
project member; assign that person a task, then try to remove them from the team and confirm the
open task is listed and "Unassign tasks and remove" completes the removal. As the team's leader,
confirm members can be added but not removed.

**Acceptance Scenarios**:

1. **Given** a project the user can see, **When** they open its Teams tab, **Then** they see its
   non-archived teams with name, description, leader and member count, each linking to the team
   page; an empty state is shown when there are none.
2. **Given** an Admin or the project's Project Manager, **When** they create or edit a team (name,
   optional description, optional leader), **Then** the team is saved and shown; leaders are chosen
   from active users with the Team Leader role who are not on another team of the project, and a
   leader from outside the project joins it.
3. **Given** a team page, **When** it loads, **Then** it shows the team's details and its members
   with open tasks and estimated and logged time; an archived team is labelled and read-only.
4. **Given** an Admin, the project's Project Manager or the team's leader, **When** they add a
   member, **Then** only eligible people are offered (Admins and the Project Manager: any active
   non-Admin user, who joins the project if needed; the leader: project members) and nobody already
   on a team of the project.
5. **Given** an Admin or the project's Project Manager, **When** they remove a member and confirm,
   **Then** the member leaves the team and the project (a Project Manager only leaves the team);
   **When** the member still has open tasks, **Then** the dialog lists them and offers "Unassign
   tasks and remove".
6. **Given** an Admin or the project's Project Manager, **When** they archive a team and confirm,
   **Then** it is archived and they return to the project's Teams tab.

---

### User Story 9 - Real-time notifications (Priority: P3, added 2026-12-07)

Signed-in users see a bell in the app header with their unread count, open a panel of their newest
notifications, and go straight to the related task or project. New notifications appear without
reloading.

**Why this priority**: Useful awareness, but every notified change is also visible on the
relevant pages.

**Independent Test**: Sign in as a Member in one browser and as the Project Manager in another;
assign the Member a task; confirm the Member's unread badge increases, a short message appears and
their task lists refresh without reloading; open the notification and confirm it leads to the task
and is marked read; stop the service briefly and confirm no error appears and the bell recovers.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** any app page loads, **Then** the header shows a bell with
   the unread count (if any).
2. **Given** the bell, **When** the user opens it, **Then** the newest notifications are listed
   with title, message, time and unread marker, with "Mark all as read"; selecting one marks it
   read and opens its page.
3. **Given** a signed-in user, **When** a new notification is sent to them, **Then** the unread
   count updates, a short message appears and the related screens refresh, without reloading.
4. **Given** the real-time connection cannot be established or drops, **When** the user keeps
   working, **Then** no error is shown on the page and the connection is retried in the background.
5. **Given** two users with the same task page open, **When** one adds, edits or deletes a comment,
   **Then** the other sees the change in the comment thread without reloading (FR-048).

---

### Edge Cases

- **Session ends mid-form**: if the session cannot be renewed while a form is being submitted,
  the user is sent to sign-in; after signing in they return to the page. Unsaved input may be
  lost and the "session ended" message says so.
- **Stale data**: saving a task or project that someone else changed shows a conflict message,
  keeps the user's input, and offers to load the latest version.
- **Not found vs. forbidden**: resources outside the user's scope show "not found" (the service
  does not reveal they exist); actions the user may see but not perform show "you don't have
  permission to do that" without leaving the page.
- **Role changed while signed in**: if a user's role or memberships change, actions they lose
  stop being offered after their next page load, and any attempt in between is refused by the
  service with a clear message.
- **Archived records**: archived projects and tasks are read-only and labelled; they are excluded
  from dashboard totals and default lists.
- **"Today" is the UTC date**: the service rejects future work dates using the UTC calendar date.
  The log-time date picker uses the same rule so that a user ahead of or behind UTC is not offered
  a date the service will refuse; all other dates and times are displayed in the user's local
  time.
- **Service unreachable or slow**: pages show a retry option rather than a blank screen; actions
  that fail for network reasons tell the user nothing was saved.
- **Too many attempts**: when the service limits sign-in or password-reset attempts, the user sees
  a "too many attempts, try again later" message.
- **Signed-in user opens an email link** for activation or reset: the page still works; activation
  and reset do not require being signed out.
- **Deep links**: addresses for a project or a task (as used in notification emails) open the
  right page directly after sign-in.
- **Long text and many items**: long titles, descriptions and comments wrap or truncate with full
  text available; lists with many items page instead of growing without limit.
- **Language switch mid-task**: switching language while a form is open keeps the entered values
  and any shown errors (re-shown in the new language).
- **Untranslated service text**: a service message without a translation is never shown raw in
  the other language; the user sees the translated generic message for that kind of error.
- **Bidirectional text**: an English project name inside an Arabic page (or the reverse), task
  keys, email addresses and durations render readably and do not reorder neighbouring text.
- **Small screens**: navigation collapses into a menu, tables scroll horizontally inside their
  card, and every action remains reachable on a phone-sized screen.
- **Unexpected page error**: if a page fails while rendering, the user sees a friendly "Something
  went wrong" message with "Try again" and a link to the dashboard (signed-in pages keep the app
  shell); raw error text is never shown.
- **Removing a team member who still has open tasks**: the removal is refused, the dialog lists
  the open tasks (key and title), and the user can confirm "Unassign tasks and remove" or cancel.
- **Real-time connection unavailable**: if the notification connection cannot start or drops
  (service restarting, network loss, expired access), the page keeps working, the connection is
  retried in the background, and the unread count is still refreshed periodically; no connection
  error is shown on the page. If the session cannot be renewed, the normal session-ended flow
  applies.
- **Photo refused**: a file with another extension or type, or larger than 2 MB, is refused with
  the reason next to the photo; a refusal from the service (for example content that does not
  match the extension) is shown the same way.

## Requirements *(mandatory)*

### Functional Requirements

**Application shell and session**

- **FR-001**: The web app MUST replace all template sample pages, sample data and template
  navigation with the Project Tracker screens in this spec; no template demo page (sales
  dashboard, NFT marketplace, demo tables, demo profile, right-to-left demo) MUST remain
  reachable.
- **FR-002**: The app MUST provide a shell for signed-in users with navigation to Dashboard,
  Projects, My tasks, Available tasks and My time (plus Users for Admins), the signed-in user's
  name and role, a notification bell (FR-044), a light/dark mode switch, a language switch
  (Arabic/English), and an account menu with My profile and Sign out.
- **FR-003**: The app MUST keep the user signed in while the service allows the session to be
  renewed, renewing it without user action, and MUST send the user to sign-in with a "session
  ended" message when it cannot be renewed.
- **FR-004**: Protected addresses opened without a valid session MUST lead to sign-in and then
  back to the requested address.
- **FR-005**: Sign out MUST end the session on the service and remove all session data held by
  the browser.
- **FR-006**: The app MUST NOT store passwords, and MUST NOT expose session secrets in addresses,
  page text or logs.

**Authentication pages**

- **FR-007**: The app MUST provide sign-in, create account, activate account / set password
  (used by both activation and invitation links), forgot password and reset password pages, at
  the addresses the service puts in its emails, plus an email-confirmation page that confirms the
  link with the service and reports success or an invalid/expired link.
- **FR-008**: Sign-in failures MUST show one generic message; registration and forgot-password
  MUST show the same confirmation whether or not the email exists.
- **FR-009**: Password pages MUST show the password rules, check them and the confirmation match
  before submitting, and explain invalid or expired links with the next step to take.

**Projects**

- **FR-010**: Users MUST be able to list visible projects (paged, searchable by name or key,
  filterable by status) and open a project detail page with status, priority, dates, manager,
  members, estimated vs. logged effort, the task split across the five task statuses, its teams,
  and time summary (when permitted).
- **FR-011**: Admins MUST be able to create a project from the UI with all fields defined in spec
  002 (name, key, description, start date, target end date, priority, Project Manager).
- **FR-012**: Admins and the project's Project Manager MUST be able to change project status from
  the UI, and Admins MUST be able to archive a project; only status changes the user is allowed
  to make MUST be offered. The status dialog MUST open with the current status pre-selected
  (labelled "(current)") and MUST NOT allow saving until a different status is chosen.

**Tasks**

- **FR-013**: Users MUST be able to list a project's tasks with paging, filters (team, assignee,
  status, priority, due-date range), sorting and search by title or key, with filters kept in the
  page address so a filtered list can be bookmarked and shared.
- **FR-014**: Users MUST be able to open a task page showing all task fields, estimate vs. logged
  time, comments, and status and assignment history.
- **FR-015**: Admins, the project's Project Manager and Team Leaders (within their team) MUST be
  able to create, edit and archive tasks from the UI; these actions MUST NOT be shown to Members.
- **FR-016**: Users allowed to change a task's status MUST be able to do so with an optional note;
  only statuses reachable under the five-status workflow (New, To do, Active, Resolved, Closed;
  see Clarifications 2026-12-07) MUST be offered, including Closed only from Resolved unless the
  user is an Admin or the project's Project Manager (override, confirmed first). The status dialog
  MUST open with the current status pre-selected (labelled "(current)") and MUST NOT allow saving
  until a different status is chosen.
- **FR-017**: Users allowed to assign MUST be offered only eligible assignees (Admins and the
  project's Project Manager: any active non-Admin user, including people outside the project;
  Team Leaders: members of their team), and MUST be able to unassign.
- **FR-018**: Users MUST be able to see a list of their assigned tasks across projects and a list
  of available tasks they can self-assign, and self-assign with one action.
- **FR-019**: Users who can see a task MUST be able to comment; edit and delete actions on a
  comment MUST appear only while the service would allow them (author within 15 minutes; Admin or
  the project's Project Manager for deletion at any time).

**Time logs**

- **FR-020**: Users MUST be able to log time on an accessible task with work date, duration
  (entered as hours and minutes, recorded as whole minutes, 1 minute to 24 hours) and optional
  note.
- **FR-021**: Users MUST be able to list their own time entries with a date-range filter and the
  total for the range, and edit or delete their own entries while the 7-day correction window is
  open; Admins MUST be able to correct any entry they can see.
- **FR-022**: Task pages MUST show the task's time entries to users permitted to see them.

**Dashboard**

- **FR-023**: Signed-in users MUST land on a dashboard showing the spec 002 summary cards and
  charts for their scope (without the removed over-time chart), plus their own upcoming deadlines
  and logged time, using the service's figures without recalculating them. Every chart MUST label
  both axes.
- **FR-024**: Dashboard filters (date range, project, team, assignee, status, priority) MUST
  apply to every card and chart together and be clearable in one action.

**Cross-cutting behaviour**

- **FR-025**: Every page that loads data MUST show a loading state, an empty state that says what
  is missing and what to do next, and an error state with a retry action.
- **FR-026**: When the service refuses input, its messages MUST be shown next to the fields it
  names; messages not tied to a field MUST be shown at the top of the form. Entered values MUST be
  kept.
- **FR-027**: "Not found" responses MUST show a friendly not-found page; "forbidden" responses
  MUST show a permission message without discarding the page; conflict (stale version) responses
  MUST follow the Edge Cases rule; rate-limit responses MUST show a "try again later" message.
- **FR-028**: The UI MUST show only the actions the signed-in user's role and relationship to the
  record allow, and MUST still treat the service's decision as final.
- **FR-029**: Actions that change data MUST prevent double submission and confirm success
  visibly; destructive actions (archive, delete comment, delete time entry) MUST ask for
  confirmation first.
- **FR-030**: Every page MUST be usable on screens from 360 px wide (phone) to desktop, and in
  both light and dark mode.
- **FR-031**: Every page MUST be operable by keyboard alone, label every form field, and keep
  visible focus; status and priority MUST NOT be conveyed by colour alone (a status always shows
  its icon and name).
- **FR-032**: Dates and times MUST be displayed in the user's local time zone and in the format of
  the selected language, except where the Edge Cases define UTC behaviour.

**Languages (Arabic and English)**

- **FR-033**: Every page, including the public account pages and every message, label, button,
  validation hint, empty/error state, chart title and status/priority/role name, MUST be available
  in Arabic and English.
- **FR-034**: Users MUST be able to switch language from every page (signed in or not); the switch
  MUST take effect immediately without losing their place or unsaved form input, and MUST be
  remembered on that browser for later visits.
- **FR-035**: A first-time visitor MUST see the language that matches their browser's preferred
  language when it is Arabic or English, and English otherwise.
- **FR-036**: In Arabic the whole layout MUST read right-to-left (navigation, tables, forms,
  dialogs, charts, pagination and directional icons mirrored); in English it MUST read
  left-to-right. Mixed content (task keys such as "WEB-1", emails, numbers, user-entered text)
  MUST display in its natural direction without breaking the surrounding layout.
- **FR-037**: Page addresses MUST NOT change with the language, so links in emails, bookmarks and
  shared filtered lists work in both languages.
- **FR-038**: Content entered by users and names of projects, people and labels MUST be shown as
  entered and never translated. Messages that come from the service and have no translation MUST
  be replaced by the matching translated generic message for their kind (validation, permission,
  not found, conflict, rate limit, unavailable), keeping any field association.

**Added 2026-12-07 (see Clarifications)**

- **FR-039**: An unexpected error while rendering a page MUST show a friendly, translated "Something
  went wrong" message with a retry action and a link to the dashboard, never raw error text;
  signed-in pages MUST keep the app shell usable, and an error in the root layout MUST still show a
  fixed bilingual message with a retry action.
- **FR-040**: Every table MUST use one shared table component, and every paged list one shared
  pager: server-side paging of 10 rows per page, "Page X of Y", Previous/Next and numbered page
  links, no pager when one page holds everything, sortable column headers where the list supports
  sorting, and horizontal scrolling on small screens.
- **FR-041**: A project's Teams tab MUST list its non-archived teams (name, description, leader,
  member count), each linking to a team page; Admins and the project's Project Manager MUST be able
  to create a team (name, optional description, optional leader) there.
- **FR-042**: The team page MUST show the team's details and its members with their open tasks and
  estimated and logged time on the team; Admins and the project's Project Manager MUST be able to
  edit and archive (with confirmation) the team; an archived team MUST be labelled and read-only.
  Leaders MUST be chosen from active users with the Team Leader role who are not on another team
  of the project.
- **FR-043**: Admins, the project's Project Manager and the team's leader MUST be able to add a
  member (Admins and the Project Manager from any active non-Admin user, the leader from the
  project's members; never someone already on a team of the project). Only Admins and the project's
  Project Manager MUST be able to remove a member; removal MUST be confirmed, MUST say that the
  person also leaves the project (except the Project Manager), and, when the service refuses
  because of open tasks, MUST list those tasks and offer to unassign them and remove the member.
- **FR-044**: The app shell MUST show a notification bell with the unread count and a panel of the
  newest notifications, where the user can open a notification's page (marking it read), and mark
  one or all as read.
- **FR-045**: New notifications MUST arrive without reloading: the bell, the related screens and a
  short message update when one arrives. Connection failures MUST be retried in the background
  without showing an error on the page, and session tokens MUST stay unreadable by scripts.
- **FR-046**: Each task and project status MUST have one colour (light and dark shade) and one icon
  used consistently in badges, the status distribution bar and status charts; the five task
  statuses MUST be shown in workflow order, and the task split MUST be shown as one bar with a
  legend giving each status's count and share.
- **FR-047**: The profile photo picker SHOULD open on `.png`, `.jpg`, `.jpeg` and `.webp` files;
  the app MUST NOT validate the file itself (the service is the only judge) and MUST show the
  service's reason when it refuses a file.
- **FR-048**: An open task page MUST show comment changes made by anyone (added, edited, deleted)
  without reloading, MUST catch up after a lost connection, and MUST keep working over plain
  requests when the real-time connection is unavailable.

**Added 2026-12-08/09 (see Clarifications)**

- **FR-049**: The comment box MUST suggest people to mention when the user types `@` (the
  project's active members and manager, never the user themselves), be operable by keyboard as a
  combobox, show `@Name` while editing, save mentions in the service's mention format, and show
  saved mentions as chips.
- **FR-050**: The task form MUST refuse a start or due date before today (UTC) when it is set on
  create or changed on edit, keep an unchanged past date valid, and read "today" when validating.
- **FR-051**: The profile page MUST change the password in two steps (passwords, then the emailed
  6-digit code) with the code's remaining time, "Resend code" and "Cancel"; MUST show the service's
  reason for a wrong current password or code; and MUST sign in again with the new password after
  success (or send the user to sign-in if that fails). Password fields MUST offer show/hide.
- **FR-052**: The app MUST send the site's language with every service request and at sign-in,
  MUST save it to the account when a signed-in user switches language (without delaying or failing
  the switch), and MUST show notifications in the site's language from their data, falling back to
  the stored English text.
- **FR-053**: The profile page MUST let users edit an optional Arabic first and last name
  (right-to-left inputs); avatars without a photo MUST show first-name + last-name initials.

### Key Entities

The UI introduces no new stored data; it presents the spec 002 entities.

- **Session**: The signed-in state for one browser — who the user is, their role, and the ability
  to renew access — ending at sign-out or when renewal is refused.
- **User (as shown)**: Display name, role, photo or initials (first + last name); used in headers,
  assignee pickers, member lists, comment authors and mention suggestions.
- **Project, Task, Comment, Task history entry, Time log, Dashboard figures**: As defined in spec
  002, read from and saved to the service. Task status is one of five (New, ToDo, Active,
  Resolved, Closed) since 2026-12-07.
- **Team, Team member (as shown)**: Name, description, leader, member count; members with open
  tasks and estimated/logged time on the team. A person is on at most one team per project.
- **Notification (as shown)**: Title and message in the site's language (built from the
  notification's data; English as stored for older ones), time, read state and the page it links to.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time Admin can sign in, create a project with a manager, and create and
  assign its first task in under 3 minutes without help.
- **SC-002**: A Member can find a task assigned to them and log time on it in under 30 seconds
  from the home page.
- **SC-003**: Users stay signed in through a full 8-hour working day of normal use without being
  asked for their password again, as long as the service keeps their session renewable.
- **SC-004**: 100% of the actions a role cannot perform (per spec 002) are absent from that role's
  screens in a walkthrough of every page with each of the four roles.
- **SC-005**: 100% of service refusals tested (validation, not found, forbidden, conflict, rate
  limit) produce a specific, human-readable message; no screen ever shows raw error codes or a
  blank page.
- **SC-006**: Pages show their first meaningful content within 2 seconds, and in-page actions
  (status change, comment, log time) confirm within 1 second, on a typical office connection
  against the spec 002 performance baseline.
- **SC-007**: Every page passes a check at 360 px width and in dark mode with no horizontally cut
  off content or unreachable action.
- **SC-008**: Dashboard numbers shown match the service's figures for the same user and filters in
  100% of tested cases.
- **SC-009**: No template sample content (sample names, sample products, NFT pages, demo charts)
  is reachable anywhere in the app.
- **SC-010**: 100% of the visible text on every page is shown in the selected language (no
  untranslated labels or messages) in a walkthrough of every page in both languages.
- **SC-011**: Every page in Arabic passes a right-to-left check at desktop and 360 px widths:
  navigation, tables, forms and charts are mirrored and nothing overlaps or is cut off.
- **SC-012**: Switching language takes under 1 second and never loses form input.

## Assumptions

- **No backend changes**: The service from spec 002 provides every capability used here. The only
  service-side changes are configuration — the link base address used in emails points to this
  web app, and the web app's origin is allowed to call the service — and do not count as new
  capability. The service's own minimal built-in sign-in, registration and activation pages are
  superseded by this web app's pages. (Core slice only: the 2026-12-07 amendments came with service
  changes made under spec 002; see Clarifications.)
- **Email link addresses**: The web app serves pages at the paths the service already uses in its
  emails: account activation / invitation (`activate`), password reset (`reset-password`), email
  confirmation (`confirm-email`, handled minimally: confirm and redirect), project (`projects/<id>`)
  and task (`tasks/<id>`).
- **Session model**: The service issues a short-lived access credential and a longer-lived renewal
  credential at sign-in; the web app renews access silently and treats a refused renewal as the
  end of the session. There is no "remember me" option in this slice.
- **Language and direction**: Arabic (right-to-left) and English (left-to-right). The language is
  chosen per browser and, since 2026-12-09, also saved to the signed-in user's account so the
  service's emails use it (FR-052). Numbers are shown with Western digits (0–9) in both languages
  so task keys, durations and counts read the same everywhere. Emails are written by the service
  in English or Arabic (spec 002 FR-044); service error text stays English and is translated by
  the app. The template's right-to-left demo page is removed and
  replaced by real bilingual support.
- **Out of scope for this slice** (second pass): user administration (create/invite users, roles,
  deactivate), team management screens (teams are shown only as filter values and task fields),
  notifications inbox and unread badge, profile/photo/email change and change-password, admin
  email settings, audit log, and editing project details other than status and archive.
  *Amended 2026-12-07*: user administration (`/admin/users`), the profile page (`/profile`),
  team management (User Story 8) and the notification bell (User Story 9) have since been built.
  Still out of scope: admin email settings, audit log, a full-page notifications inbox, and
  editing project details other than status and archive.
- **Visual style**: The existing theme's colours, typography, cards and light/dark mode are kept
  as the visual base; template branding is already removed (step 1).
- **Scope of time entries on task pages** follows spec 002 visibility: Members see their own
  entries, Team Leaders their team's, Project Managers their project's, Admins all.
- **Browser support**: Current versions of the major desktop and mobile browsers.
