import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MyTasks } from 'features/my-work/MyTasks';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('myWork.myTasks'))('title') };
}

export default function Page() {
  return (
    <Suspense>
      <MyTasks />
    </Suspense>
  );
}
