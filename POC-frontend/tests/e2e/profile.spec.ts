import { expect, test } from '@playwright/test';
import { requireAccount, signIn } from './helpers';

// `/profile` against the running service: reach it from the account menu, change the job title, then restore it.
test.describe('My profile', () => {
  requireAccount('admin');

  test('opens from the account menu and saves personal details', async ({ page }) => {
    await signIn(page, 'admin');
    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('menuitem', { name: 'My profile' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: 'My profile', level: 1 })).toBeVisible();

    const details = page.getByRole('region', { name: 'Personal details' });
    const jobTitle = details.getByLabel(/Job title/);
    const original = await jobTitle.inputValue();
    const changed = `E2E ${Date.now().toString(36)}`;

    await jobTitle.fill(changed);
    await details.getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('Your details were saved.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Personal details' }).getByLabel(/Job title/)).toHaveValue(changed);

    await page.getByRole('region', { name: 'Personal details' }).getByLabel(/Job title/).fill(original);
    await page.getByRole('region', { name: 'Personal details' }).getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('Your details were saved.').last()).toBeVisible();
  });
});
