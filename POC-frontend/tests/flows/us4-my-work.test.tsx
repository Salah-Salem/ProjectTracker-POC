import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { server } from '../msw/server';
import { db, fail } from '../msw/handlers';
import { renderApp, nav } from '../render';
import { MyTasks } from 'features/my-work/MyTasks';
import { AvailableTasks } from 'features/my-work/AvailableTasks';
import { TaskDetail } from 'features/tasks/TaskDetail';

// spec.md US4 AS1–AS4.
const rowKeys = () =>
  screen
    .queryAllByRole('row')
    .map((r) => r.getAttribute('data-key'))
    .filter(Boolean);

describe('US4 — my tasks', () => {
  it('lists my open tasks with project, badges and the overdue marker', async () => {
    renderApp(<MyTasks />, { role: 'member', url: '/my/tasks' });
    await waitFor(() => expect(rowKeys()).toEqual(['WEB-1', 'WEB-2', 'WEB-3', 'WEB-4', 'WEB-5', 'WEB-8', 'WEB-10']));
    const late = screen.getByText('Late task').closest('[role="row"]') as HTMLElement;
    expect(within(late).getByText('Overdue')).toBeInTheDocument();
    expect(within(late).getByRole('link', { name: 'WEB' })).toHaveAttribute('href', '/projects/1');
  });

  it('includes done tasks through the URL toggle', async () => {
    const { user } = renderApp(<MyTasks />, { role: 'member', url: '/my/tasks' });
    await screen.findByText('Late task');
    await user.click(screen.getByRole('checkbox', { name: /include resolved and closed/i }));
    await waitFor(() => expect(nav.url()).toBe('/my/tasks?includeDone=true'));
    await waitFor(() => expect(rowKeys()).toContain('WEB-7'));
    expect(rowKeys()).toContain('WEB-6');
  });

  it('pages through my tasks', async () => {
    const base = db().tasks[0];
    db().tasks.push(...Array.from({ length: 20 }, (_, i) => ({ ...base, id: 300 + i, key: `WEB-${40 + i}`, title: `Mine ${i}` })));
    const { user } = renderApp(<MyTasks />, { role: 'member', url: '/my/tasks' });
    expect(await screen.findByText(/^Page 1 of \d+$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(nav.url()).toBe('/my/tasks?page=2'));
  });

  it('shows an empty state linking to available tasks', async () => {
    renderApp(<MyTasks />, { role: 'admin', url: '/my/tasks' });
    expect(await screen.findByText('You have no open tasks')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /browse available tasks/i })).toHaveAttribute('href', '/my/available');
  });
});

describe('US4 — available tasks', () => {
  it('takes a task: it leaves Available and appears in My tasks', async () => {
    const { user, unmount } = renderApp(<AvailableTasks />, { role: 'member', url: '/my/available' });
    const row = (await screen.findByText('Pick me up')).closest('[role="row"]') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: /take task/i }));
    await waitFor(() => expect(screen.queryByText('Pick me up')).not.toBeInTheDocument());
    expect(db().tasks.find((t) => t.id === 9)!.assignee?.id).toBe('u-mem');
    expect(await screen.findByText(/you took WEB-9/i)).toBeInTheDocument();
    unmount();

    renderApp(<MyTasks />, { role: 'member', url: '/my/tasks' });
    expect(await screen.findByText('Pick me up')).toBeInTheDocument();
  });

  it('shows "no longer available" on 409 and refetches', async () => {
    server.use(fail('post', '/tasks/9/self-assign', 409, { detail: 'The task is no longer available.' }));
    const { user } = renderApp(<AvailableTasks />, { role: 'member', url: '/my/available' });
    const row = (await screen.findByText('Pick me up')).closest('[role="row"]') as HTMLElement;
    db().tasks.find((t) => t.id === 9)!.assignee = db().tasks[0].assignee; // someone else took it
    await user.click(within(row).getByRole('button', { name: /take task/i }));
    expect(await screen.findByText('This task is no longer available.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Pick me up')).not.toBeInTheDocument());
  });

  it('shows an empty state when nothing is available', async () => {
    db().tasks.find((t) => t.id === 9)!.allowSelfAssignment = false;
    renderApp(<AvailableTasks />, { role: 'member', url: '/my/available' });
    expect(await screen.findByText('No tasks are available right now')).toBeInTheDocument();
  });

  it('offers "Take task" on the task page when self-assignment is allowed', async () => {
    const { user } = renderApp(<TaskDetail taskId={9} />, { role: 'member', url: '/tasks/9' });
    await user.click(await screen.findByRole('button', { name: /take task/i }));
    await waitFor(() => expect(db().tasks.find((t) => t.id === 9)!.assignee?.id).toBe('u-mem'));
    expect(await screen.findByText('Mona Member', { selector: 'dd bdi' })).toBeInTheDocument();
  });
});

describe('US4 — Arabic', () => {
  it('shows the list and the action in Arabic', async () => {
    renderApp(<AvailableTasks />, { role: 'member', locale: 'ar', url: '/my/available' });
    expect(await screen.findByRole('heading', { name: 'المهام المتاحة' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'تولَّ المهمة' })).toBeInTheDocument();
  });
});
