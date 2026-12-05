import { expect, test, type Page } from '@playwright/test';
import { requireAccount, seedProject, seedTask, signIn } from './helpers';

// quickstart.md US5 steps 1–3: log time on a task, client-side limits, My time list and total.
const utcDate = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const loggedOn = (page: Page) => page.locator('div').filter({ has: page.locator('dt', { hasText: /^Logged$/ }) }).locator('dd');

test.describe('US5 — time', () => {
  requireAccount('admin');

  test('log time, see the limits, then edit and delete it from My time', async ({ page }) => {
    await signIn(page, 'admin');
    const project = await seedProject(page);
    const task = await seedTask(page, project.id, { title: `Timed ${project.key}`, assigneeId: project.me.id });

    // Step 1: 1 h 30 m today; the task's logged time goes up without a reload.
    await page.goto(`/tasks/${task.id}`);
    await expect(loggedOn(page)).toHaveText('0 m');
    await page.getByRole('button', { name: 'Log time' }).click();
    const dialog = page.getByRole('dialog', { name: 'Log time' });
    await expect(dialog.getByLabel('Work date')).toHaveValue(utcDate());
    await expect(dialog.getByLabel('Work date')).toHaveAttribute('max', utcDate());

    // Step 2: 0 m and 25 h are blocked beside the field.
    await dialog.getByLabel('Hours').fill('0');
    await dialog.getByLabel('Minutes').fill('0');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Enter between 1 minute and 24 hours.')).toBeVisible();
    await dialog.getByLabel('Hours').fill('25');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText(/Enter between 1 minute and 24 hours\.|Enter whole hours/)).toBeVisible();
    await dialog.getByLabel('Work date').fill(utcDate(1));
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText("The date can't be in the future.")).toBeVisible();

    await dialog.getByLabel('Work date').fill(utcDate());
    await dialog.getByLabel('Hours').fill('1');
    await dialog.getByLabel('Minutes').fill('30');
    await dialog.getByLabel('Description').fill(`e2e ${project.key}`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Time logged.')).toBeVisible();
    await expect(loggedOn(page)).toHaveText('1 h 30 m');

    // Step 3: My time lists it with the range total; edit and delete work.
    await page.goto(`/my/time?from=${utcDate()}&to=${utcDate()}`);
    const row = page.getByRole('row').filter({ hasText: `e2e ${project.key}` });
    await expect(row).toBeVisible();
    await expect(page.getByTestId('range-total')).not.toHaveText('—');

    await row.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit time entry' });
    await edit.getByLabel('Minutes').fill('45');
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Time entry updated.')).toBeVisible();
    await expect(row).toContainText('1 h 45 m');

    await row.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog', { name: 'Delete time entry?' }).getByRole('button', { name: 'Delete entry' }).click();
    await expect(page.getByText('Time entry deleted.')).toBeVisible();
    await expect(row).toHaveCount(0);
  });
});
