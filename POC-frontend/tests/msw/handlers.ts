import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Comment, ProjectDetail, Task, TaskStatus, TimeLog, User } from 'lib/api/types';
import { freshDb, me, NOW, people, type Db, type RoleKey } from './fixtures';

// Contract-shaped handlers for `/bff/api/*` (tasks.md T022). Tests change state with
// `setRole()` / `db()` and override single endpoints with `server.use(...)` + `fail()`.
export const BFF = 'http://localhost:3000/bff/api';

let state: { db: Db; role: RoleKey } = { db: freshDb(), role: 'admin' };
export function resetState(role: RoleKey = 'admin') {
  state = { db: freshDb(), role };
}
export const setRole = (role: RoleKey) => (state.role = role);
export const db = () => state.db;
const caller = () => people[state.role];
/** The caller's full user record (kept in `db.users` so profile edits show up in `/auth/me`). */
const self = (): User => state.db.users.find((u) => u.id === caller().id) ?? me(state.role);
/** A 1×1 PNG, served for users who have a photo. */
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
export const CURRENT_PASSWORD = 'Current#1';
/** The security code the mock "emails" for a password change. */
export const PASSWORD_CODE = '246810';

/** A Problem Details error response. */
export function problem(
  status: number,
  // Any other key is a Problem Details extension member (RFC 9457), e.g. `openTasks` on a member-removal 409.
  extra: { detail?: string; errors?: Record<string, string[]>; title?: string; headers?: Record<string, string> } & Record<string, unknown> = {},
) {
  const { headers, ...body } = extra;
  return HttpResponse.json(
    { title: body.title ?? 'Error', status, ...body },
    { status, headers: { 'content-type': 'application/problem+json', ...headers } },
  );
}
/** Overrides one endpoint with an error, e.g. `server.use(fail('get', '/projects', 403))`. */
export function fail(
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  status: number,
  extra: Parameters<typeof problem>[1] = {},
) {
  return http[method](`${BFF}${path}`, () => problem(status, extra));
}
export const sessionEnded = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) =>
  fail(method, path, 401, { title: 'Session ended', headers: { 'X-Session-Ended': '1' } });

function page<T>(items: T[], url: URL, extra: Record<string, unknown> = {}) {
  const p = Number(url.searchParams.get('page') ?? 1);
  const size = Number(url.searchParams.get('pageSize') ?? 20);
  return { page: p, pageSize: size, totalCount: items.length, items: items.slice((p - 1) * size, p * size), ...extra };
}
const notFound = () => problem(404, { title: 'Not found' });
const findProject = (id: unknown) => state.db.projects.find((p) => p.id === Number(id));
const findTask = (id: unknown) => state.db.tasks.find((t) => t.id === Number(id));
const visibleProjects = () =>
  state.role === 'admin'
    ? state.db.projects
    : state.db.projects.filter((p) => state.db.members[p.id]?.some((m) => m.user.id === caller().id));

export const handlers: HttpHandler[] = [
  // ---- auth
  http.post('http://localhost:3000/bff/auth/login', () => new HttpResponse(null, { status: 204 })),
  http.post('http://localhost:3000/bff/auth/logout', () => new HttpResponse(null, { status: 204 })),
  http.get(`${BFF}/auth/me`, () => HttpResponse.json(self())),
  http.post(`${BFF}/auth/register`, () => new HttpResponse(null, { status: 202 })),
  http.post(`${BFF}/auth/forgot-password`, () => new HttpResponse(null, { status: 202 })),
  http.post(`${BFF}/auth/activate`, () => new HttpResponse(null, { status: 204 })),
  http.post(`${BFF}/auth/reset-password`, () => new HttpResponse(null, { status: 204 })),
  http.post(`${BFF}/auth/confirm-email`, () => new HttpResponse(null, { status: 204 })),

  // ---- own profile
  http.put(`${BFF}/users/me/language`, async ({ request }) => {
    self().preferredLanguage = ((await request.json()) as { language: 'en' | 'ar' }).language;
    return new HttpResponse(null, { status: 204 });
  }),
  http.put(`${BFF}/users/me/profile`, async ({ request }) => {
    const body = (await request.json()) as Partial<User>;
    const user = self();
    Object.assign(user, {
      firstName: body.firstName,
      lastName: body.lastName,
      firstNameAr: body.firstNameAr ?? null,
      lastNameAr: body.lastNameAr ?? null,
      displayName: body.displayName,
      jobTitle: body.jobTitle ?? null,
      phoneNumber: body.phoneNumber ?? null,
      preferredLanguage: body.preferredLanguage ?? null,
      ...(body.notificationPreferences ? { notificationPreferences: { ...body.notificationPreferences } } : {}),
    });
    return HttpResponse.json(user);
  }),
  http.post(`${BFF}/users/me/email`, async ({ request }) => {
    const { newEmail } = (await request.json()) as { newEmail: string };
    if (state.db.users.some((u) => u.email.toLowerCase() === newEmail.toLowerCase())) return problem(409, { detail: 'This email address is already in use.' });
    self().pendingEmail = newEmail;
    return new HttpResponse(null, { status: 202 });
  }),
  http.put(`${BFF}/users/me/photo`, async ({ request }) => {
    // Checked as text: undici's multipart parser can't run under jsdom's File global.
    const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data') && (await request.text()).includes('name="file"');
    if (!multipart) return problem(400, { errors: { file: ['A photo file is required.'] } });
    self().hasPhoto = true;
    return new HttpResponse(null, { status: 204 });
  }),
  http.delete(`${BFF}/users/me/photo`, () => {
    self().hasPhoto = false;
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${BFF}/users/:id/photo`, ({ params }) =>
    state.db.users.find((u) => u.id === params.id)?.hasPhoto ? new HttpResponse(PNG, { headers: { 'content-type': 'image/png' } }) : notFound(),
  ),
  http.post(`${BFF}/auth/change-password/code`, async ({ request }) => {
    const { currentPassword } = (await request.json()) as { currentPassword: string };
    if (currentPassword !== CURRENT_PASSWORD) return problem(400, { errors: { currentPassword: ['The current password is incorrect.'] } });
    return HttpResponse.json({ expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString() }, { status: 202 });
  }),
  http.post(`${BFF}/auth/change-password`, async ({ request }) => {
    const { currentPassword, code } = (await request.json()) as { currentPassword: string; code: string };
    if (currentPassword !== CURRENT_PASSWORD) return problem(400, { errors: { currentPassword: ['The current password is incorrect.'] } });
    if (code !== PASSWORD_CODE) return problem(400, { errors: { code: ['The security code is incorrect or has expired.'] } });
    return new HttpResponse(null, { status: 204 });
  }),

  // ---- users (Admin)
  http.get(`${BFF}/users`, ({ request }) => {
    const url = new URL(request.url);
    const q = url.searchParams;
    const term = (q.get('search') ?? '').toLowerCase();
    const users = state.db.users.filter(
      (u) =>
        (!q.get('role') || u.role === q.get('role')) &&
        (!q.has('isActive') || String(u.isActive) === q.get('isActive')) &&
        (!term || u.displayName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)),
    );
    return HttpResponse.json(page(users, url));
  }),
  http.post(`${BFF}/users`, async ({ request }) => {
    const body = (await request.json()) as { email: string; firstName: string; lastName: string; role: User['role']; jobTitle?: string };
    if (state.db.users.some((u) => u.email === body.email)) return problem(409, { detail: 'A user with this email already exists.' });
    const user: User = {
      ...me('member'),
      ...body,
      id: `u-${state.db.nextId++}`,
      jobTitle: body.jobTitle ?? null,
      displayName: `${body.firstName} ${body.lastName}`,
      invitationAccepted: false,
      createdAt: NOW,
    };
    state.db.users.push(user);
    return HttpResponse.json(user, { status: 201 });
  }),
  http.put(`${BFF}/users/:id`, async ({ params, request }) => {
    const user = state.db.users.find((u) => u.id === params.id);
    if (!user) return notFound();
    const body = (await request.json()) as Partial<User>;
    const activeAdmins = state.db.users.filter((u) => u.role === 'Admin' && u.isActive);
    if (user.role === 'Admin' && body.role !== 'Admin' && activeAdmins.length === 1) return problem(409, { detail: 'The last active Admin cannot be demoted.' });
    Object.assign(user, body);
    return HttpResponse.json(user);
  }),
  http.patch(`${BFF}/users/:id/status`, async ({ params, request }) => {
    const user = state.db.users.find((u) => u.id === params.id);
    if (!user) return notFound();
    user.isActive = ((await request.json()) as { isActive: boolean }).isActive;
    return new HttpResponse(null, { status: 204 });
  }),
  http.post(`${BFF}/users/:id/invitation`, ({ params }) => {
    const user = state.db.users.find((u) => u.id === params.id);
    if (!user) return notFound();
    return user.invitationAccepted ? problem(409, { detail: 'The invitation was already accepted.' }) : new HttpResponse(null, { status: 202 });
  }),
  http.delete(`${BFF}/users/:id`, ({ params }) => {
    const user = state.db.users.find((u) => u.id === params.id);
    if (!user) return notFound();
    if (user.invitationAccepted) return problem(409, { detail: 'Deactivate this user instead.' });
    state.db.users = state.db.users.filter((u) => u !== user);
    return new HttpResponse(null, { status: 204 });
  }),

  // ---- projects
  http.get(`${BFF}/projects`, ({ request }) => {
    const url = new URL(request.url);
    const search = url.searchParams.get('search')?.toLowerCase();
    const status = url.searchParams.get('status');
    const items = visibleProjects()
      .filter((p) => !search || p.name.toLowerCase().includes(search) || p.key.toLowerCase() === search)
      .filter((p) => !status || p.status === status);
    return HttpResponse.json(page(items, url));
  }),
  http.post(`${BFF}/projects`, async ({ request }) => {
    const body = (await request.json()) as { name: string; description?: string | null; projectManagerId: string };
    if ((body.description ?? '').length > 500) {
      return problem(400, { title: 'Validation failed', errors: { description: ['The description must be at most 500 characters.'] } });
    }
    const id = state.db.nextId++;
    const created: ProjectDetail = { ...state.db.projects[0], ...body, description: body.description ?? null, id, key: `P${id}`, status: 'New', version: 1 };
    state.db.projects.push(created);
    state.db.members[created.id] = [];
    return HttpResponse.json(created, { status: 201, headers: { location: `/bff/api/projects/${created.id}` } });
  }),
  http.get(`${BFF}/projects/:id`, ({ params }) => {
    const p = findProject(params.id);
    return p && visibleProjects().includes(p) ? HttpResponse.json(p) : notFound();
  }),
  http.patch(`${BFF}/projects/:id/status`, async ({ params, request }) => {
    const p = findProject(params.id);
    if (!p) return notFound();
    const body = (await request.json()) as { status: ProjectDetail['status']; version: number };
    if (body.version !== p.version) return problem(409, { detail: 'The record was changed by someone else.' });
    Object.assign(p, { status: body.status, version: p.version + 1 });
    return HttpResponse.json(p);
  }),
  http.post(`${BFF}/projects/:id/archive`, ({ params }) => {
    const p = findProject(params.id);
    if (!p) return notFound();
    Object.assign(p, { isArchived: true, status: 'Archived' });
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(`${BFF}/projects/:id/members`, ({ params }) => HttpResponse.json(state.db.members[Number(params.id)] ?? [])),
  http.get(`${BFF}/projects/:id/teams`, ({ params }) =>
    HttpResponse.json(state.db.teams.filter((t) => t.projectId === Number(params.id))),
  ),
  http.get(`${BFF}/projects/:id/time-summary`, ({ params }) => {
    const logs = state.db.timeLogs.filter((l) => findTask(l.taskId)?.projectId === Number(params.id));
    const total = logs.reduce((s, l) => s + l.durationMinutes, 0);
    return HttpResponse.json({
      totalMinutes: total,
      byUser: [{ user: people.member, minutes: total }],
      byTask: [{ taskId: 3, taskKey: 'WEB-3', estimatedMinutes: 120, loggedMinutes: total }],
    });
  }),

  // ---- tasks
  http.get(`${BFF}/projects/:id/tasks`, ({ params, request }) => {
    const url = new URL(request.url);
    const sp = url.searchParams;
    const statuses = sp.getAll('status');
    const priorities = sp.getAll('priority');
    const search = sp.get('search')?.toLowerCase();
    const assignee = sp.get('assigneeId');
    const items = state.db.tasks
      .filter((t) => t.projectId === Number(params.id))
      .filter((t) => !statuses.length || statuses.includes(t.status))
      .filter((t) => !priorities.length || priorities.includes(t.priority))
      .filter((t) => !search || t.title.toLowerCase().includes(search) || t.key.toLowerCase() === search)
      .filter((t) =>
        !assignee ? true : assignee === 'none' ? !t.assignee : t.assignee?.id === (assignee === 'me' ? caller().id : assignee),
      );
    return HttpResponse.json(page(items, url));
  }),
  http.post(`${BFF}/projects/:id/tasks`, async ({ params, request }) => {
    const body = (await request.json()) as Partial<Task> & { assigneeId?: string | null };
    const p = findProject(params.id)!;
    const n = state.db.tasks.filter((t) => t.projectId === p.id).length + 1;
    const assignee = Object.values(people).find((u) => u.id === body.assigneeId) ?? null;
    const created: Task = {
      ...state.db.tasks[0],
      ...body,
      id: state.db.nextId++,
      key: `${p.key}-${n}`,
      projectId: p.id,
      status: 'New',
      assignee,
      reporter: caller(),
      loggedMinutes: 0,
      version: 1,
    };
    state.db.tasks.push(created);
    return HttpResponse.json(created, { status: 201, headers: { location: `/bff/api/tasks/${created.id}` } });
  }),
  http.get(`${BFF}/tasks/mine`, ({ request }) => {
    const url = new URL(request.url);
    const includeDone = url.searchParams.get('includeDone') === 'true';
    const items = state.db.tasks.filter(
      (t) => t.assignee?.id === caller().id && (includeDone || !['Resolved', 'Closed'].includes(t.status)),
    );
    return HttpResponse.json(page(items, url));
  }),
  http.get(`${BFF}/tasks/available`, ({ request }) =>
    HttpResponse.json(page(state.db.tasks.filter((t) => !t.assignee && t.allowSelfAssignment), new URL(request.url))),
  ),
  http.get(`${BFF}/tasks/:id`, ({ params }) => {
    const t = findTask(params.id);
    return t ? HttpResponse.json(t) : notFound();
  }),
  http.put(`${BFF}/tasks/:id`, async ({ params, request }) => {
    const t = findTask(params.id);
    if (!t) return notFound();
    const body = (await request.json()) as Partial<Task>;
    if (body.version !== t.version) return problem(409, { detail: 'The record was changed by someone else.' });
    Object.assign(t, body, { version: t.version + 1 });
    return HttpResponse.json(t);
  }),
  http.patch(`${BFF}/tasks/:id/status`, async ({ params, request }) => {
    const t = findTask(params.id);
    if (!t) return notFound();
    const body = (await request.json()) as { status: TaskStatus; version: number; note?: string };
    if (body.version !== t.version) return problem(409, { detail: 'The record was changed by someone else.' });
    (state.db.history[t.id] ??= []).push({
      kind: 'Status',
      oldValue: t.status,
      newValue: body.status,
      note: body.note ?? null,
      changedBy: caller(),
      changedAt: NOW,
    });
    Object.assign(t, { status: body.status, version: t.version + 1 });
    return HttpResponse.json(t);
  }),
  http.patch(`${BFF}/tasks/:id/assignee`, async ({ params, request }) => {
    const t = findTask(params.id);
    if (!t) return notFound();
    const body = (await request.json()) as { assigneeId: string | null; version: number };
    if (body.version !== t.version) return problem(409, { detail: 'The record was changed by someone else.' });
    const assignee = Object.values(people).find((u) => u.id === body.assigneeId) ?? null;
    Object.assign(t, { assignee, version: t.version + 1 });
    return HttpResponse.json(t);
  }),
  http.post(`${BFF}/tasks/:id/self-assign`, ({ params }) => {
    const t = findTask(params.id);
    if (!t) return notFound();
    if (t.assignee) return problem(409, { detail: 'The task is no longer available.' });
    Object.assign(t, { assignee: caller(), version: t.version + 1 });
    return HttpResponse.json(t);
  }),
  http.post(`${BFF}/tasks/:id/archive`, () => new HttpResponse(null, { status: 204 })),
  http.get(`${BFF}/tasks/:id/history`, ({ params }) => HttpResponse.json(state.db.history[Number(params.id)] ?? [])),

  // ---- comments
  http.get(`${BFF}/tasks/:id/comments`, ({ params, request }) =>
    HttpResponse.json(page(state.db.comments[Number(params.id)] ?? [], new URL(request.url))),
  ),
  http.post(`${BFF}/tasks/:id/comments`, async ({ params, request }) => {
    const { content } = (await request.json()) as { content: string };
    const c: Comment = {
      id: state.db.nextId++,
      taskId: Number(params.id),
      author: caller(),
      content,
      createdAt: NOW,
      updatedAt: NOW,
      canEdit: true,
    };
    (state.db.comments[Number(params.id)] ??= []).push(c);
    return HttpResponse.json(c, { status: 201 });
  }),
  http.put(`${BFF}/comments/:id`, async ({ params, request }) => {
    const { content } = (await request.json()) as { content: string };
    const c = Object.values(state.db.comments).flat().find((x) => x.id === Number(params.id));
    if (!c) return notFound();
    c.content = content;
    return HttpResponse.json(c);
  }),
  http.delete(`${BFF}/comments/:id`, ({ params }) => {
    for (const list of Object.values(state.db.comments)) {
      const i = list.findIndex((x) => x.id === Number(params.id));
      if (i >= 0) list.splice(i, 1);
    }
    return new HttpResponse(null, { status: 204 });
  }),

  // ---- time logs
  http.get(`${BFF}/tasks/:id/time-logs`, ({ params }) =>
    HttpResponse.json(state.db.timeLogs.filter((l) => l.taskId === Number(params.id))),
  ),
  http.post(`${BFF}/tasks/:id/time-logs`, async ({ params, request }) => {
    const body = (await request.json()) as { workDate: string; durationMinutes: number; description?: string | null };
    const t = findTask(params.id);
    if (!t) return notFound();
    const log: TimeLog = {
      id: state.db.nextId++,
      taskId: t.id,
      taskKey: t.key,
      user: caller(),
      workDate: body.workDate,
      durationMinutes: body.durationMinutes,
      description: body.description ?? null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    state.db.timeLogs.push(log);
    t.loggedMinutes += body.durationMinutes;
    return HttpResponse.json(log, { status: 201 });
  }),
  http.get(`${BFF}/time-logs`, ({ request }) => {
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const items = state.db.timeLogs
      .filter((l) => l.user.id === caller().id)
      .filter((l) => (!from || l.workDate >= from) && (!to || l.workDate <= to))
      .sort((a, b) => b.workDate.localeCompare(a.workDate));
    return HttpResponse.json(page(items, url, { totalMinutes: items.reduce((s, l) => s + l.durationMinutes, 0) }));
  }),
  http.put(`${BFF}/time-logs/:id`, async ({ params, request }) => {
    const log = state.db.timeLogs.find((l) => l.id === Number(params.id));
    if (!log) return notFound();
    Object.assign(log, await request.json());
    return HttpResponse.json(log);
  }),
  http.delete(`${BFF}/time-logs/:id`, ({ params }) => {
    state.db.timeLogs = state.db.timeLogs.filter((l) => l.id !== Number(params.id));
    return new HttpResponse(null, { status: 204 });
  }),

  // ---- dashboard
  http.get(`${BFF}/dashboard/summary`, () => HttpResponse.json(state.db.summary)),
  http.get(`${BFF}/dashboard/:chart`, ({ params }) => {
    const c = state.db.charts[String(params.chart)];
    return c ? HttpResponse.json(c) : notFound();
  }),
];
