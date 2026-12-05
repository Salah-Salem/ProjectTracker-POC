import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProjectForm } from 'features/projects/ProjectForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('projects.form'))('title') };
}

export default function NewProjectPage() {
  return <ProjectForm />;
}
