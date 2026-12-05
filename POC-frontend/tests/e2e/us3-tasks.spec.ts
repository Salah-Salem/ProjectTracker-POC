import { expect, test } from '@playwright/test';
import { requireAccount, seedProject, signIn } from './helpers';

// quickstart.md US3 steps 1–4: create a task, move it through the workflow and see each step
// in History. The project is seeded through the BFF with the signed-in session.
test.describe('US3 — tasks', () => {
  requireAccount('admin');

  test('create, progress to Closed and see the history', async ({ page }) => {
    await signIn(page, 'admin');
    const project = await seedProject(page);

    await page.goto(`/projects/${project.id}/tasks/new`);
    await page.getByLabel('Title').fill('Build the login form');
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page).toHaveURL(/\/tasks\/\d+$/);
    await expect(page.getByRole('heading', { name: 'Build the login form' })).toBeVisible();

    for (const status of ['In progress', 'Resolved', 'Closed']) {
      await page.getByRole('button', { name: 'Change status' }).click();
      await page.getByLabel('New status').selectOption({ label: status });
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('Status changed.').first()).toBeVisible();
    }
    const history = page.getByRole('list', { name: 'History' });
    await expect(history.getByRole('listitem')).toHaveCount(3);
    await expect(history).toContainText('Resolved → Closed');
  });
});
