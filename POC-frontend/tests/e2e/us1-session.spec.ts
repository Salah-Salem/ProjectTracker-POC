import { expect, test } from '@playwright/test';
import { accounts, requireAccount } from './helpers';

// quickstart.md US1 steps 1–6.
const { email: EMAIL, password: PASSWORD } = accounts.admin;
requireAccount('admin');

test.describe('US1 — session', () => {
  test('deep link → sign-in → back to the link', async ({ page }) => {
    await page.goto('/projects?status=Active');
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fprojects%3Fstatus%3DActive/);
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/projects\?status=Active$/);
  });

  test('a wrong password shows the generic message', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill('definitely-wrong');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('The email or password is incorrect');
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test('cookies are HttpOnly, no tokens in web storage; sign out then Back shows no data', async ({ page, context }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const cookies = await context.cookies();
    for (const name of ['pt_at', 'pt_rt']) {
      const c = cookies.find((x) => x.name === name);
      expect(c, name).toBeTruthy();
      expect(c!.httpOnly).toBe(true);
      expect(c!.sameSite).toBe('Lax');
    }
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    for (const c of cookies.filter((x) => x.name === 'pt_at' || x.name === 'pt_rt')) expect(storage).not.toContain(c.value);
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/pt_at|pt_rt/);

    await page.getByRole('button', { name: /account menu/i }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.goBack();
    await expect(page).toHaveURL(/\/sign-in/);
  });
});
