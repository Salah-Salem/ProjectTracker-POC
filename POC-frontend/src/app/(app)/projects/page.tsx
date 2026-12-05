import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProjectList } from 'features/projects/ProjectList';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('projects.list'))('title') };
}

export default function ProjectsPage() {
  return (
    <Suspense>
      <ProjectList />
    </Suspense>
  );
}
