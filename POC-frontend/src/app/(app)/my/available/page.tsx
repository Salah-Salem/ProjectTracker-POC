import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AvailableTasks } from 'features/my-work/AvailableTasks';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('myWork.available'))('title') };
}

export default function Page() {
  return (
    <Suspense>
      <AvailableTasks />
    </Suspense>
  );
}
