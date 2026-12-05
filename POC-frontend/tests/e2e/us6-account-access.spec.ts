import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// quickstart.md US6 steps 1–4. The service writes emails as .eml files (Email:FileDirectory);
// this suite reads the newest one sent to a run-unique address and follows its link. It needs
// the API running locally from POC-backend with the file mail sender (the Development default).
const MAIL_DIR = resolve(process.env.PT_E2E_MAIL_DIR ?? '../POC-backend/src/ProjectTracker.Api/App_Data/mail');
const PASSWORD = 'E2e#Pass1';

const hasMailDir = (() => {
  try {
    return statSync(MAIL_DIR).isDirectory();
  } catch {
    return false;
  }
})();

const decode = (s: string) => s.replace(/&amp;/g, '&');

/** Waits for an email to `to` whose link path is `/{path}`, and returns that link's path and query. */
async function linkFromMail(to: string, path: string, after: number): Promise<string> {
  let link: string | null = null;
  await expect
    .poll(
      () => {
        const files = readdirSync(MAIL_DIR)
          .filter((f) => f.endsWith('.eml'))
          .map((f) => join(MAIL_DIR, f))
          .filter((f) => statSync(f).mtimeMs >= after - 1000)
          .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
        for (const file of files) {
          const text = readFileSync(file, 'utf8');
          if (!new RegExp(`^To:.*${to.replace(/[.+]/g, '\\$&')}`, 'mi').test(text)) continue;
          const href = text.match(new RegExp(`href="(https?://[^"]+/${path}\\?[^"]+)"`))?.[1];
          if (href) {
            const url = new URL(decode(href));
            link = `${url.pathname}${url.search}`; // rebased onto the app under test
            return true;
          }
        }
        return false;
      },
      { timeout: 15_000, message: `an email to ${to} with a /${path} link` },
    )
    .toBe(true);
  return link!;
}

async function setPassword(page: Page, password: string, confirm = password) {
  await page.getByLabel('New password').fill(password);
  await page.getByLabel('Confirm the password').fill(confirm);
}

test.describe('US6 — account access', () => {
  test.skip(!hasMailDir, `Set PT_E2E_MAIL_DIR or run the API so that ${MAIL_DIR} exists.`);

  test('register, activate, reuse the link, then reset the password', async ({ page }) => {
    const email = `e2e-${Date.now().toString(36)}@example.test`;

    // Step 1: the same confirmation for a new email and an existing one.
    const start = Date.now();
    await page.goto('/register');
    await page.getByLabel('First name').fill('E2E');
    await page.getByLabel('Last name').fill('Runner');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Create account' }).click();
    const confirmation = await page.getByRole('status').textContent();
    expect(confirmation).toContain('Check your email');

    // Step 2: activate from the emailed link; a rule-breaking password is a field error.
    const activate = await linkFromMail(email, 'activate', start);
    await page.goto(activate);
    await expect(page.getByText(email)).toBeVisible();
    await setPassword(page, 'weak');
    await page.getByRole('button', { name: 'Activate account' }).click();
    await expect(page.getByText("The password doesn't meet all the rules below.")).toBeVisible();
    await setPassword(page, PASSWORD);
    await page.getByRole('button', { name: 'Activate account' }).click();
    await expect(page).toHaveURL(/\/sign-in\?reason=activated$/);

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).not.toHaveURL(/\/sign-in/);
    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in/);

    // The existing email gets the same confirmation.
    await page.goto('/register');
    await page.getByLabel('First name').fill('E2E');
    await page.getByLabel('Last name').fill('Runner');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('status')).toHaveText(confirmation!);

    // Step 3: the used activation link shows the next step.
    await page.goto(activate);
    await setPassword(page, PASSWORD);
    await page.getByRole('button', { name: 'Activate account' }).click();
    await expect(page.getByRole('alert')).toContainText("This link can't be used");

    // Step 4: the same message for a known and an unknown email, then reset via the link.
    const resetStart = Date.now();
    const messages: (string | null)[] = [];
    for (const address of [email, `nobody-${Date.now().toString(36)}@example.test`]) {
      await page.goto('/forgot-password');
      await page.getByLabel('Email').fill(address);
      await page.getByRole('button', { name: 'Send reset link' }).click();
      messages.push(await page.getByRole('status').textContent());
    }
    expect(messages[0]).toBe(messages[1]);

    await page.goto(await linkFromMail(email, 'reset-password', resetStart));
    await setPassword(page, `${PASSWORD}2`);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page).toHaveURL(/\/sign-in\?reason=password-reset$/);
  });
});
