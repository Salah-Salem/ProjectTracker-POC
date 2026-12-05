import { routeId } from 'lib/route-id';
import { TaskForm } from 'features/tasks/TaskForm';

export default async function EditTaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  return <TaskForm mode="edit" taskId={routeId((await params).taskId)} />;
}
