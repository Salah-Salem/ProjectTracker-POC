import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('errors.notFoundPage');
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-6xl font-bold text-brand-500 dark:text-brand-200" aria-hidden="true">
        404
      </p>
      <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{t('title')}</h1>
      <p className="max-w-md text-gray-600 dark:text-gray-400">{t('body')}</p>
      <Link href="/dashboard" className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600">
        {t('home')}
      </Link>
    </main>
  );
}
