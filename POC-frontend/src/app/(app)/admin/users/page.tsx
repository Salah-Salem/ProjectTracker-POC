import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { UserList } from 'features/users/UserList';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('users');
  return { title: t('title') };
}

export default function UsersPage() {
  return (
    <Suspense>
      <UserList />
    </Suspense>
  );
}
