import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { dirOf, isLocale } from 'i18n/locale';
import { Providers } from './providers';
import 'styles/index.css';
import Script from 'next/script';
import { statusCss } from 'lib/status-theme';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: { default: t('appName'), template: `%s · ${t('appName')}` }, manifest: '/manifest.json' };
}

export const viewport: Viewport = { themeColor: '#4318FF', width: 'device-width', initialScale: 1 };

// Applies the saved theme before first paint (localStorage `pt-ui`, data-model.md §9).
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem('pt-ui')||'{}').state||{};var t=s.theme||'system';
var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const raw = await getLocale();
  const locale = isLocale(raw) ? raw : 'en';
  return (
    <html lang={locale} dir={dirOf(locale)} suppressHydrationWarning>
      <head>
        {/* Status colours as CSS variables (light and dark), from the single status theme. */}
        <style id="status-colors" dangerouslySetInnerHTML={{ __html: statusCss() }} />
        <Script id="theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning>
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
