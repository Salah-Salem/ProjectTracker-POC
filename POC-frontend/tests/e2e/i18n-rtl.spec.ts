import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { appRoutes, overflows, requireAccount, seedProject, signIn } from './helpers';

// quickstart.md "Languages" 1–5 (FR-033–FR-038, SC-010–SC-012).
const en = JSON.parse(readFileSync(resolve('messages/en.json'), 'utf8')) as Record<string, unknown>;

/** English UI phrases worth looking for: multi-word values with their ICU arguments removed. */
const englishPhrases = (() => {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      for (const part of v.split(/\{[^}]*\}/)) {
        const p = part.replace(/[.…:?!]+$/, '').trim();
        if (/^[A-Za-z][A-Za-z ,'’-]{6,}$/.test(p) && p.includes(' ')) out.add(p);
      }
    } else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(en);
  return [...out];
})();

async function setLocale(page: Page, locale: 'en' | 'ar') {
  await page.context().addCookies([{ name: 'pt_locale', value: locale, url: page.url().startsWith('http') ? page.url() : 'http://localhost:3000' }]);
}

test.describe('Languages', () => {
  test.describe('Arabic preferred', () => {
    test.use({ locale: 'ar', extraHTTPHeaders: { 'Accept-Language': 'ar,en;q=0.5' } });
    test('Accept-Language picks Arabic, right-to-left', async ({ page }) => {
      await page.goto('/sign-in');
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('تسجيل الدخول');
    });
  });

  test.describe('English preferred', () => {
    test.use({ locale: 'en-US', extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' } });
    test('Accept-Language picks English, left-to-right', async ({ page }) => {
      await page.goto('/sign-in');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    });

    test('switching keeps the form input, is fast, and persists', async ({ page, context }) => {
      await page.goto('/forgot-password');
      await page.getByLabel('Email').fill('half@example');
      const before = page.url();
      const started = Date.now();
      await page.getByRole('button', { name: /العربية/ }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('إعادة تعيين كلمة المرور');
      expect(Date.now() - started).toBeLessThan(1000);
      expect(page.url()).toBe(before);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByLabel('البريد الإلكتروني')).toHaveValue('half@example');

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
      const second = await context.newPage();
      await second.goto('/sign-in');
      await expect(second.locator('html')).toHaveAttribute('lang', 'ar');
    });
  });

  test.describe('Arabic, signed in', () => {
    requireAccount('admin');

    test('every route is mirrored, fits, and has no English UI text', async ({ page }, info) => {
      await signIn(page, 'admin');
      const routes = await appRoutes(page);
      await setLocale(page, 'ar');
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(await overflows(page), route).toBe(false);
        if (info.project.name !== 'mobile-360') {
          // The sidebar sits on the right in RTL.
          const box = await page.getByRole('navigation', { name: 'التنقل الرئيسي' }).boundingBox();
          const width = page.viewportSize()!.width;
          expect(box!.x + box!.width, route).toBeGreaterThan(width / 2);
        }
        const text = await page.locator('body').innerText();
        const leaked = englishPhrases.filter((p) => text.includes(p));
        expect(leaked, route).toEqual([]);
        expect(text, route).not.toMatch(/[٠-٩]/); // Western digits only
      }
    });

    test('a duplicate project key shows an Arabic error beside Key', async ({ page }) => {
      await signIn(page, 'admin');
      const existing = await seedProject(page);
      await setLocale(page, 'ar');
      await page.goto('/projects/new');
      await page.getByLabel(/^الرمز/).fill(existing.key);
      await page.getByLabel(/^الاسم/).fill('مشروع مكرر');
      const pm = page.getByLabel(/مدير المشروع/);
      await pm.selectOption({ index: 1 });
      await page.getByRole('button', { name: /إنشاء المشروع/ }).click();
      const key = page.getByLabel(/^الرمز/);
      await expect(key).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByText('هذا الرمز مستخدم في مشروع آخر.')).toBeVisible();
    });
  });
});
