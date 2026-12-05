import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MyTime } from 'features/time/MyTime';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('time.mine'))('title') };
}

export default function Page() {
  return (
    <Suspense>
      <MyTime />
    </Suspense>
  );
}
