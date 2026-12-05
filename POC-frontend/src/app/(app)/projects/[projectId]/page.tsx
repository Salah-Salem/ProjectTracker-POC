import { Suspense } from 'react';
import { routeId } from 'lib/route-id';
import { ProjectDetail } from 'features/projects/ProjectDetail';

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const id = routeId((await params).projectId);
  return (
    <Suspense>
      <ProjectDetail projectId={id} />
    </Suspense>
  );
}
