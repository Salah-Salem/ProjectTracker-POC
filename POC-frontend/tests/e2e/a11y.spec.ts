import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PUBLIC_ROUTES, appRoutes, requireAccount, signIn } from './helpers';

// T113 / FR-031: axe on every route, light and dark, English and Arabic. Serious and critical
// violations fail the test.
async function audit(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), label).toEqual([]);
}

const setTheme = (page: Page, theme: 'light' | 'dark') =>
  page.addInitScript((t) => localStorage.setItem('pt-ui', JSON.stringify({ state: { theme: t, sidebarCollapsed: false }, version: 1 })), theme);

for (const theme of ['light', 'dark'] as const) {
  test.describe(`a11y — ${theme}`, () => {
    test('public routes', async ({ page }) => {
      await setTheme(page, theme);
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await audit(page, `${theme} ${route}`);
      }
    });

    test.describe('signed in', () => {
      requireAccount('admin');

      test('app routes, English and Arabic', async ({ page, context }) => {
        await setTheme(page, theme);
        await signIn(page, 'admin');
        const routes = await appRoutes(page);
        for (const locale of ['en', 'ar']) {
          await context.addCookies([{ name: 'pt_locale', value: locale, url: page.url() }]);
          for (const route of routes) {
            await page.goto(route);
            await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
            await page.waitForLoadState('networkidle');
            await audit(page, `${theme} ${locale} ${route}`);
          }
        }
      });
    });
  });
}
