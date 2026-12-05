import { expect, test, type Page } from '@playwright/test';
import { requireAccount, signIn } from './helpers';

// quickstart.md US7 steps 1–2, as Admin, PM and Member: the cards match the service's figures
// for that user, and a project filter changes every card and chart together.
const bff = (page: Page) => ({ 'X-PT-Client': 'web', Origin: new URL(page.url()).origin });

async function serviceSummary(page: Page, query = '') {
  const res = await page.request.get(`/bff/api/dashboard/summary${query}`, { headers: bff(page) });
  expect(res.ok()).toBe(true);
  return res.json() as Promise<{ scope: string; tasks: { total: number; overdue: number; assignedToMe: number } }>;
}

for (const role of ['admin', 'pm', 'member'] as const) {
  test.describe(`US7 — dashboard as ${role}`, () => {
    requireAccount(role);

    test('cards match the service and the project filter applies to everything', async ({ page }) => {
      await signIn(page, role, '/dashboard');
      await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();

      const expected = await serviceSummary(page);
      await expect(page.getByTestId('card-tasks')).toHaveText(String(expected.tasks.total));
      await expect(page.getByTestId('card-overdue')).toHaveText(String(expected.tasks.overdue));
      await expect(page.getByTestId('card-assigned')).toHaveText(String(expected.tasks.assignedToMe));
      if (expected.scope === 'Personal') {
        await expect(page.getByRole('heading', { name: 'Workload' })).toHaveCount(0);
        await expect(page.getByTestId('card-logged')).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { name: 'Workload' })).toBeVisible();
      }

      // Step 2: filter by the first visible project; every dashboard request carries it.
      const project = page.getByLabel('Project');
      const options = await project.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
      test.skip(options.length === 0, 'No visible projects to filter by.');
      const requests: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/bff/api/dashboard/')) requests.push(r.url());
      });
      await project.selectOption(options[0]);
      await expect(page).toHaveURL(new RegExp(`projectId=${options[0]}`));
      const filtered = await serviceSummary(page, `?projectId=${options[0]}`);
      await expect(page.getByTestId('card-tasks')).toHaveText(String(filtered.tasks.total));
      await expect.poll(() => requests.length).toBeGreaterThan(1);
      expect(requests.every((u) => new URL(u).searchParams.get('projectId') === options[0])).toBe(true);

      await page.getByRole('button', { name: 'Clear all' }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.getByTestId('card-tasks')).toHaveText(String(expected.tasks.total));
    });
  });
}
