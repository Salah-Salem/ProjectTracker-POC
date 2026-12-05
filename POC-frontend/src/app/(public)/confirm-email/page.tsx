import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ConfirmEmail } from 'features/auth/ConfirmEmail';
import { one, type SearchParams } from 'lib/search-params';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.confirmEmail');
  return { title: t('title'), referrer: 'no-referrer' };
}

/** Email link: `confirm-email?userId=…&email=…&token=…` (contracts/ui-routes.md). */
export default async function ConfirmEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return <ConfirmEmail userId={one(params.userId)} email={one(params.email)} token={one(params.token)} />;
}
