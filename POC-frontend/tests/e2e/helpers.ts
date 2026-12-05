import { expect, test, type Page } from '@playwright/test';

// e2e accounts come from the environment (never committed). The Admin account is required;
// role-specific suites skip themselves when their account is not configured.
export const accounts = {
  admin: { email: process.env.PT_E2E_EMAIL ?? '', password: process.env.PT_E2E_PASSWORD ?? '' },
  pm: { email: process.env.PT_E2E_PM_EMAIL ?? '', password: process.env.PT_E2E_PM_PASSWORD ?? '' },
  member: { email: process.env.PT_E2E_MEMBER_EMAIL ?? '', password: process.env.PT_E2E_MEMBER_PASSWORD ?? '' },
};

export function requireAccount(role: keyof typeof accounts) {
  test.skip(!accounts[role].email || !accounts[role].password, `Set the PT_E2E_* credentials for ${role} to run this suite.`);
}

export async function signIn(page: Page, role: keyof typeof accounts, next = '/dashboard') {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(accounts[role].email);
  await page.getByLabel('Password', { exact: true }).fill(accounts[role].password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

/** A project key that is unique per run: a letter plus base-36 time digits (≤ 10 chars). */
export const uniqueKey = (prefix = 'E') => `${prefix}${Date.now().toString(36).toUpperCase()}`.slice(0, 10);

const bffHeaders = (page: Page) => ({ 'X-PT-Client': 'web', Origin: new URL(page.url()).origin, 'content-type': 'application/json' });

/** Creates a project with the signed-in user as a member, through the BFF. Returns its id and key. */
export async function seedProject(page: Page) {
  const headers = bffHeaders(page);
  const me = await (await page.request.get('/bff/api/auth/me', { headers })).json();
  const managers = await (await page.request.get('/bff/api/users?role=ProjectManager&isActive=true', { headers })).json();
  test.skip(!managers.items?.length, 'Needs at least one active project manager.');
  const key = uniqueKey('S');
  const res = await page.request.post('/bff/api/projects', { headers, data: { key, name: `E2E ${key}`, projectManagerId: managers.items[0].id } });
  expect(res.status()).toBe(201);
  const project = await res.json();
  await page.request.post(`/bff/api/projects/${project.id}/members`, { headers, data: { userId: me.id } });
  return { id: project.id as number, key, me };
}

/** Creates a task in a project through the BFF. */
export async function seedTask(page: Page, projectId: number, data: Record<string, unknown>) {
  const res = await page.request.post(`/bff/api/projects/${projectId}/tasks`, { headers: bffHeaders(page), data: { allowSelfAssignment: false, ...data } });
  expect(res.status()).toBe(201);
  return res.json() as Promise<{ id: number; key: string }>;
}

/** Every app route, with ids from freshly seeded data (contracts/ui-routes.md). */
export async function appRoutes(page: Page) {
  const project = await seedProject(page);
  const task = await seedTask(page, project.id, { title: `Route check ${project.key}`, assigneeId: project.me.id });
  return [
    '/dashboard',
    '/projects',
    '/projects/new',
    `/projects/${project.id}`,
    `/projects/${project.id}?tab=tasks`,
    `/projects/${project.id}/tasks/new`,
    `/tasks/${task.id}`,
    `/tasks/${task.id}/edit`,
    '/my/tasks',
    '/my/available',
    '/my/time',
    '/admin/users',
    '/profile',
  ];
}

export const PUBLIC_ROUTES = ['/sign-in', '/register', '/forgot-password', '/activate', '/reset-password', '/confirm-email'];

/** True when the page is wider than the viewport (horizontal scrolling). */
export const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
