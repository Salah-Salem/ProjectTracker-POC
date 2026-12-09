# Quickstart: Project Tracker Web UI — Core Slice

This guide checks that the finished feature works. References:
- Routes and page states: [contracts/ui-routes.md](./contracts/ui-routes.md)
- BFF behaviour: [contracts/bff.md](./contracts/bff.md)
- Client rules: [data-model.md](./data-model.md)
- Service behaviour: [spec 002 quickstart](../002-project-tracker-mvp/quickstart.md)

## Prerequisites

- .NET SDK 11 and the service set up per the spec 002 quickstart, with the initial Admin in user
  secrets.
- Node.js 22 or later (24 has been tested) and npm.
- Playwright browsers, needed for the e2e tests only: `npx playwright install chromium` in
  `POC-frontend`.

## 1. Run the service with links pointing to the web app

```powershell
cd POC-backend
$env:Email__AppBaseUrl = "http://localhost:3000"   # emailed links open the web app
dotnet run --project src/ProjectTracker.Api --urls http://localhost:5112
```

No CORS change is needed: the browser only talks to the web app, and the web app's BFF calls the
service. The notification WebSocket reaches the service through the web app's
`/bff/hubs/notifications` rewrite; the service accepts it from the origins in
`Realtime:AllowedOrigins` (`http://localhost:3000` in `appsettings.Development.json`, otherwise
the origin of `Email:AppBaseUrl`).

## 2. Run the web app

```powershell
cd POC-frontend
Copy-Item .env.example .env.local      # PT_API_BASE_URL=http://localhost:5112
npm ci
npm run api:types                      # regenerate types from the spec 002 contract
npm run dev                            # http://localhost:3000
```

`PT_API_BASE_URL` must also be set when running `npm run build`, because the hub rewrite is fixed
at build time.

## 3. Automated checks (all must pass)

```powershell
cd POC-frontend
npm run typecheck
npm run lint
npm test             # Vitest: unit + component/flow suites (MSW); BFF, stores, i18n parity
npm run build
npm run e2e          # Playwright against the running service (step 1) and web app (step 2)
cd ../POC-backend
dotnet test ProjectTracker.slnx   # unchanged service, still green
```

## 4. Manual walkthrough (one per story; expected results in brackets)

**Mail.** With `Email:Mode=File`, emails are written to
`POC-backend/src/ProjectTracker.Api/App_Data/mail/*.eml`. Open the newest file to follow a link.

**US1: sign in and session**
1. Open `http://localhost:3000/tasks/1` while signed out. [You are sent to `/sign-in?next=/tasks/1`.]
2. Sign in as the Admin. [You land on `/tasks/1`: either the task or a friendly not-found page.]
3. Enter a wrong password. [The generic message "Email or password is incorrect".]
4. Stay idle for 16 minutes or more, then navigate. [The page loads with no sign-in prompt: the
   silent refresh worked.]
5. Sign out, then press Back. [Sign-in page; no protected data is shown.]
6. In the browser's dev tools, check the cookies. [`pt_at` and `pt_rt` are HttpOnly. Neither
   token is present in `localStorage`, `sessionStorage` or any response body.]

**US2: projects (as Admin)**
1. Projects → New project: key `WEB`, a Project Manager, other fields. [Redirected to the WEB
   detail page; status New.]
2. Create `web` again. [An error appears beside Key.]
3. Open Change status. [The current status is pre-selected as "New (current)" and Save is
   disabled.] Choose Active and save. [Saved.] Sign in as a Member who is not in WEB and open
   `/projects/<id>`. [Not-found page.]

**US3: tasks (as the Project Manager)**
1. WEB → New task "Login page", assigned to a non-Admin user (the picker lists every active
   non-Admin user; someone outside WEB is added to it). [Key WEB-1; the task page opens.]
2. Move the task New → Active → Resolved → Closed. [Each status dialog opens with the current
   status pre-selected and Save disabled until you pick another. Each step appears in History.
   Statuses not allowed by the five-status workflow are never offered; from New, To do or Active
   the PM also sees "Closed (override)", which asks for confirmation.]
3. Open the task in two tabs, edit it in both, and save both. [The second save shows a conflict
   banner, keeps your input, and offers "Load latest".]
4. Add a comment. [It shows with Edit and Delete actions. After 15 minutes those actions are
   gone.]

**US4: my work (as a Member)**
1. Available tasks → Take task. [The task moves to My tasks.]
2. Take the same task from a second browser profile at the same moment. ["This task is no longer
   available"; the list refreshes.]

**US5: time**
1. On the task, choose Log time: 1 h 30 m, today. [The task's logged time increases by 1 h
   30 m.]
2. Try 0 m, 25 h, and tomorrow's UTC date. [The error appears beside the field. The date picker
   does not offer dates after the UTC date.]
3. Open My time. [The entry is listed and the range total is correct. Edit and delete work; for
   an entry older than 7 days, no actions are shown.]

**US6: account access**
1. Sign out → Create account. [The same confirmation for a new email and an existing one.]
2. Open the activation link from the `.eml` file and set a password that breaks the rules.
   [Field error.] Then set a valid password. [`/sign-in?reason=activated`, and sign-in works.]
3. Open the same link again. [An invalid-link message with the next step.]
4. Forgot password with an existing email and an unknown one. [The same message.] Reset via the
   link. [`/sign-in?reason=password-reset`.]

**US7: dashboard**
1. As the Admin, the PM and the Member, open `/dashboard`. [The cards and charts match each
   user's scope. A Member does not see empty manager-only charts. Every role sees "Due in the
   next 7 days" and their own logged time. The Tasks card shows one bar split across New, To do,
   Active, Resolved and Closed with counts and shares. There is no "over time" chart; every chart
   has axis titles; "Tasks by status" bars use the status colours; the Workload chart shows names,
   never "NaN".]
2. Apply a project filter. [Every card and chart changes together; Clear resets them.]

**US8: teams (as the Project Manager of WEB)**
1. WEB → Teams tab → New team "Frontend" with a Team Leader. [The team card appears; the leader
   list excludes people on another WEB team.]
2. Open the team → Add member: pick a user who is not in WEB. [Added to the team and to the
   project's members.]
3. Assign that user an open task, then Remove them from the team. [The dialog says they also
   leave the project, then lists the open task; "Unassign tasks and remove" completes it.]
4. Sign in as the team's leader. [Add member is offered; Remove is not.] As the PM, Archive the
   team. [Confirmation; back on the Teams tab; the team is gone from the list.]

**US9: notifications**
1. Sign in as a Member in one browser and as the PM in another. Assign the Member a task. [The
   Member's bell badge increases, a short message appears and My tasks refreshes without
   reloading.]
2. Open the bell and select the notification. [It opens the task and is marked read.] "Mark all
   as read" clears the badge.
3. Stop the service for a minute, then start it. [No error is shown on the page; the bell
   reconnects on its own.]
4. Open the same task in both browsers. Add, edit and delete a comment in one. [Each change appears
   in the other browser's comment thread without reloading.]

**Profile photo**
1. `/profile` → Upload photo. [The picker opens on .png, .jpg, .jpeg and .webp files.] Choose
   "All files" and pick a GIF, then a file over 2 MB, then a text file renamed to `.png`. [Each is
   uploaded and refused by the service; its reason is shown next to the photo.] Upload a real PNG.
   [The photo updates.]

**Profile, password and mentions (2026-12-08/09)**
1. `/profile` → Details: enter an Arabic first and last name, set Preferred language to Arabic and
   save. [Saved; the site switches to Arabic; avatars without a photo show first + last initials.]
2. Password: enter the current password and a new one twice, then "Send code". [A 6-digit code
   email (`password-change-code`) arrives; the page asks for the code and shows a 5-minute
   countdown with Resend and Cancel.] Enter a wrong code, then the right one. [An error on the
   code; then success, and you stay signed in.]
3. On a task page type `@` and part of a project member's name in the comment box, pick them with
   the keyboard and post. [The mention shows as a chip; that member's bell shows "mentioned you".]
4. As the PM with the site in English, assign a task to the user from step 1. [Their assignment
   email is in Arabic with their Arabic name; their bell shows the notification in Arabic.]
5. On the new-task form pick yesterday as the due date. [An error next to Due date.] Edit an old
   task with a past due date and change only the title. [It saves.]

**Languages (FR-033–FR-038)**
1. In a fresh browser profile with Arabic as the preferred language, open `/sign-in`. [Arabic,
   right-to-left.] With English preferred: [English, left-to-right.]
2. Fill half the New task form, then switch the language. [The same address. The input is kept,
   and labels and errors are re-shown in the other language within 1 second.]
3. In Arabic, visit every route at desktop and 360 px widths. [The layout is mirrored: navigation
   on the right, chevrons flipped, table columns start on the right. No English UI text. "WEB-1",
   emails and durations read correctly. Digits are 0–9.]
4. In Arabic, trigger a duplicate project key. [An Arabic error beside Key; no English service
   text.]
5. Reload the page and open a new tab. [The chosen language is remembered.]

**Cross-cutting**
1. With the browser at 360 px width, visit every route. [Nothing is cut off horizontally (wide
   tables scroll inside their card); the navigation is in a menu.] On a list with more than 10
   items, use the pager. ["Page X of Y", Previous/Next; numbered links from the `sm` width up.]
2. Toggle dark mode on every route. [Text stays readable and charts stay legible.]
3. Stop the service and reload any app page. [An error state with Retry, not a blank page.]
4. Visit `/admin/default`, `/rtl/rtl-default` and `/auth/sign-in`. [Not found, not found, and a
   redirect to `/sign-in`.]
5. If a page fails while rendering (for example during development), it shows "Something went
   wrong" with "Try again" and "Go to the dashboard", inside the app shell; no raw error text.
