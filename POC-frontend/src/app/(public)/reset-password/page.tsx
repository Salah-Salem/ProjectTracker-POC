import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SetPasswordForm } from 'features/auth/SetPasswordForm';
import { one, type SearchParams } from 'lib/search-params';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.setPassword.reset');
  return { title: t('title'), referrer: 'no-referrer' };
}

/** Email link: `reset-password?email=…&token=…` (contracts/ui-routes.md "Email link mapping"). */
export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <SetPasswordForm mode="reset" email={one(params.email)} token={one(params.token)} />;
}
