import { expect, test } from '@playwright/test';
import { PUBLIC_ROUTES, appRoutes, overflows, requireAccount, signIn } from './helpers';

// quickstart.md "Cross-cutting" 1–4. Runs in both projects (desktop and 360 px).
test.describe('Cross-cutting', () => {
  test('public routes fit the viewport', async ({ page }) => {
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await overflows(page), route).toBe(false);
    }
  });

  test('demo addresses are gone and the old sign-in address redirects', async ({ page }) => {
    for (const route of ['/admin/default', '/admin/data-tables', '/admin/nft-marketplace', '/admin/profile', '/rtl/rtl-default']) {
      const res = await page.goto(route);
      // Anonymous visitors are sent to sign-in first; either way the demo page itself never renders.
      if (new URL(page.url()).pathname === '/sign-in') continue;
      expect(res?.status(), route).toBe(404);
    }
    await page.goto('/auth/sign-in');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test.describe('signed in', () => {
    requireAccount('admin');

    test('every route fits the viewport, with navigation reachable', async ({ page }, info) => {
      await signIn(page, 'admin');
      const narrow = info.project.name === 'mobile-360';
      for (const route of await appRoutes(page)) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        expect(await overflows(page), route).toBe(false);
        if (narrow) {
          await page.getByRole('button', { name: 'Open menu' }).click();
          await expect(page.getByRole('dialog', { name: 'Main navigation' }).getByRole('link', { name: 'Projects' })).toBeVisible();
          await page.keyboard.press('Escape');
        } else {
          await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
        }
      }
    });

    test('dark mode applies on every route with readable text', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('pt-ui', JSON.stringify({ state: { theme: 'dark', sidebarCollapsed: false }, version: 1 })));
      await signIn(page, 'admin');
      for (const route of await appRoutes(page)) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveClass(/\bdark\b/);
        const heading = page.getByRole('heading', { level: 1 }).first();
        await expect(heading).toBeVisible();
        // Light text on the dark surface.
        const luminance = await heading.evaluate((el) => {
          const [r, g, b] = getComputedStyle(el).color.match(/\d+/g)!.map(Number);
          return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        });
        expect(luminance, route).toBeGreaterThan(0.6);
      }
    });

    test('with the service unreachable, an app page shows an error with Retry', async ({ page }) => {
      await signIn(page, 'admin');
      await page.route('**/bff/api/**', (route) => route.abort('connectionrefused'));
      await page.goto('/projects');
      await expect(page.getByRole('button', { name: 'Retry' }).first()).toBeVisible({ timeout: 15_000 });
      await page.unroute('**/bff/api/**');
      await page.getByRole('button', { name: 'Retry' }).first().click();
      await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    });
  });
});
