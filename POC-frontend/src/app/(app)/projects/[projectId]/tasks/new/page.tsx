import { routeId } from 'lib/route-id';
import { TaskForm } from 'features/tasks/TaskForm';

export default async function NewTaskPage({ params }: { params: Promise<{ projectId: string }> }) {
  return <TaskForm mode="create" projectId={routeId((await params).projectId)} />;
}
