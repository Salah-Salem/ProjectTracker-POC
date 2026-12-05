import { expect, test } from '@playwright/test';
import { requireAccount, signIn } from './helpers';

// Admin user management: invite a user, see them pending, then delete the unused invitation.
test.describe('Users (Admin)', () => {
  requireAccount('admin');

  test('invite, resend and delete a pending user', async ({ page }) => {
    const email = `e2e-invite-${Date.now().toString(36)}@example.test`;
    await signIn(page, 'admin', '/admin/users');
    await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: 'Invite user' }).click();
    const dialog = page.getByRole('dialog', { name: 'Invite a user' });
    await dialog.getByLabel('Email').fill(email);
    await dialog.getByLabel('First name').fill('E2E');
    await dialog.getByLabel('Last name').fill('Invitee');
    await dialog.getByLabel('Role').selectOption('Member');
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(`Invitation sent to ${email}.`)).toBeVisible();

    await page.getByLabel('Search').fill(email);
    const row = page.getByRole('row').filter({ hasText: email });
    await expect(row.getByText('Invitation pending')).toBeVisible();
    await row.getByRole('button', { name: /^Resend invitation/ }).click();
    await expect(page.getByText(`A new invitation was sent to ${email}.`)).toBeVisible();

    await row.getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete user' }).click();
    await expect(page.getByText(`The invitation for ${email} was deleted.`)).toBeVisible();
    await expect(row).toHaveCount(0);
  });

  test('a non-Admin sees no Users entry and no access', async ({ page }) => {
    test.skip(!process.env.PT_E2E_MEMBER_EMAIL, 'Set PT_E2E_MEMBER_* to run this check.');
    await signIn(page, 'member', '/admin/users');
    await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
  });
});
