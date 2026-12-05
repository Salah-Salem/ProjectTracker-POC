import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SetPasswordForm } from 'features/auth/SetPasswordForm';
import { one, type SearchParams } from 'lib/search-params';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.setPassword.activate');
  return { title: t('title'), referrer: 'no-referrer' };
}

/** Email link: `activate?email=…&token=…` (contracts/ui-routes.md "Email link mapping"). */
export default async function ActivatePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <SetPasswordForm mode="activate" email={one(params.email)} token={one(params.token)} />;
}
