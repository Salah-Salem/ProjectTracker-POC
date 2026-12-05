import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SignInForm } from 'features/auth/SignInForm';
import { isSignInReason } from 'features/auth/sign-in-reasons';
import { one, type SearchParams } from 'lib/search-params';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.signIn');
  return { title: t('title') };
}

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const reason = one(params.reason);
  return <SignInForm next={one(params.next)} reason={isSignInReason(reason) ? reason : null} />;
}
