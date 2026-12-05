import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { Providers } from 'app/providers';
import en from '../messages/en.json';
import ar from '../messages/ar.json';
import { setRole } from './msw/handlers';
import type { RoleKey } from './msw/fixtures';
import { nav } from './navigation';

export type Locale = 'en' | 'ar';
export const catalogues = { en, ar };

/**
 * Renders a screen inside the real app providers (fresh QueryClient and Zustand stores),
 * next-intl with the real catalogues, and the mocked router (tasks.md T023).
 */
export function renderApp(
  ui: ReactElement,
  { role = 'admin', locale = 'en', url = '/' }: { role?: RoleKey; locale?: Locale; url?: string } = {},
) {
  setRole(role);
  nav.reset(url);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = locale;
  document.documentElement.dir = dir;
  const user = userEvent.setup();
  const result = render(
    <NextIntlClientProvider locale={locale} messages={catalogues[locale]} timeZone="UTC" now={new Date('2026-12-05T10:00:00Z')}>
      <Providers>{ui}</Providers>
    </NextIntlClientProvider>,
  );
  return { ...result, user };
}

export { nav };
