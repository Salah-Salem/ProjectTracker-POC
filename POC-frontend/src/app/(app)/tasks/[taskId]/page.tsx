import { routeId } from 'lib/route-id';
import { TaskPage } from 'features/tasks/TaskPage';

export default async function TaskRoute({ params }: { params: Promise<{ taskId: string }> }) {
  return <TaskPage taskId={routeId((await params).taskId)} />;
}
