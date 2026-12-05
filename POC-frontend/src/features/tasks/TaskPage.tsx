'use client';

import { TaskTimeLogs } from 'features/time/TaskTimeLogs';
import { TaskDetail } from './TaskDetail';

/** The task page: the task detail plus the time section (US5, T093). */
export function TaskPage({ taskId }: { taskId: number }) {
  return <TaskDetail taskId={taskId} timeSection={(ctx) => <TaskTimeLogs {...ctx} />} />;
}
