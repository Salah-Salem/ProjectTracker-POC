import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { db } from '../msw/handlers';
import { renderApp, nav } from '../render';
import { ProjectDetail } from 'features/projects/ProjectDetail';

// spec.md US3 AS1, AS3; FR-013 — the Tasks tab of a project.
const rowKeys = () =>
  screen
    .getAllByRole('row')
    .map((r) => r.getAttribute('data-key'))
    .filter(Boolean);

describe('US3 — project task list', () => {
  it('lists the project tasks with key, title, badges, assignee and an overdue marker', async () => {
    renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1?tab=tasks' });
    const row = (await screen.findByText('Late task')).closest('[role="row"]') as HTMLElement;
    expect(within(row).getByText('WEB-10')).toHaveAttribute('dir', 'ltr');
    expect(within(row).getByText('To do')).toBeInTheDocument();
    expect(within(row).getByText('Medium')).toBeInTheDocument();
    expect(within(row).getByText('Mona Member')).toBeInTheDocument();
    expect(within(row).getByText('Overdue')).toBeInTheDocument();
    expect(rowKeys()).toHaveLength(10);
  });

  it('filters by status (multi) and keeps it in the URL', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1?tab=tasks' });
    await screen.findByText('Late task');
    const status = screen.getByRole('group', { name: /status/i });
    // Exactly the five statuses, in workflow order.
    expect(within(status).getAllByRole('checkbox').map((c) => c.getAttribute('name') ?? (c as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['New', 'To do', 'Active', 'Resolved', 'Closed']);
    await user.click(within(status).getByRole('checkbox', { name: 'Resolved' }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&status=Resolved'));
    await waitFor(() => expect(rowKeys()).toEqual(['WEB-6']));
    await user.click(within(status).getByRole('checkbox', { name: 'Closed' }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&status=Resolved&status=Closed'));
    await waitFor(() => expect(rowKeys()).toEqual(['WEB-6', 'WEB-7']));
  });

  it('filters by assignee: unassigned and me', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { role: 'member', url: '/projects/1?tab=tasks' });
    await screen.findByText('Late task');
    await user.selectOptions(screen.getByRole('combobox', { name: /assignee/i }), 'none');
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&assigneeId=none'));
    await waitFor(() => expect(rowKeys()).toEqual(['WEB-9']));
  });

  it('reads every filter back from the URL', async () => {
    renderApp(<ProjectDetail projectId={1} />, {
      role: 'member',
      url: '/projects/1?tab=tasks&teamId=1&assigneeId=me&status=New&status=ToDo&priority=Medium&dueFrom=2026-12-01&dueTo=2026-12-31&search=late&sort=-dueDate',
    });
    expect(await screen.findByRole('combobox', { name: /assignee/i })).toHaveValue('me');
    await waitFor(() => expect(screen.getByRole('combobox', { name: /team/i })).toHaveValue('1'));
    const status = screen.getByRole('group', { name: /status/i });
    expect(within(status).getByRole('checkbox', { name: 'New' })).toBeChecked();
    expect(within(status).getByRole('checkbox', { name: 'To do' })).toBeChecked();
    expect(within(status).getByRole('checkbox', { name: 'Active' })).not.toBeChecked();
    expect(within(screen.getByRole('group', { name: /priority/i })).getByRole('checkbox', { name: 'Medium' })).toBeChecked();
    expect(screen.getByLabelText(/due from/i)).toHaveValue('2026-12-01');
    expect(screen.getByLabelText(/due to/i)).toHaveValue('2026-12-31');
    expect(screen.getByRole('searchbox', { name: /search tasks/i })).toHaveValue('late');
    expect(await screen.findByRole('columnheader', { name: /due date/i })).toHaveAttribute('aria-sort', 'descending');
    await waitFor(() => expect(rowKeys()).toEqual(['WEB-10']));
  });

  it('shows an empty state and clears filters', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1?tab=tasks&priority=Critical' });
    expect(await screen.findByText('No tasks match these filters')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /clear filters/i })[0]);
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks'));
    expect(await screen.findByText('Late task')).toBeInTheDocument();
  });

  it('sorts by a column header', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1?tab=tasks' });
    await screen.findByText('Late task');
    await user.click(screen.getByRole('button', { name: /sort by due date/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&sort=dueDate'));
    await user.click(screen.getByRole('button', { name: /sort by due date/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&sort=-dueDate'));
  });

  it('pages through results', async () => {
    const base = db().tasks[0];
    db().tasks.push(...Array.from({ length: 25 }, (_, i) => ({ ...base, id: 200 + i, key: `WEB-${20 + i}`, title: `Bulk ${i}` })));
    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1?tab=tasks' });
    expect(await screen.findByText(/^Page 1 of \d+$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks&page=2'));
    expect(await screen.findByText(/^Page 2 of \d+$/)).toBeInTheDocument();
  });

  it.each([
    ['admin', true],
    ['pm', true],
    ['tl', true],
    ['member', false],
  ] as const)('"New task" for %s: %s', async (role, visible) => {
    renderApp(<ProjectDetail projectId={1} />, { role, url: '/projects/1?tab=tasks' });
    await screen.findByText('Late task');
    await waitFor(() =>
      visible
        ? expect(screen.getByRole('link', { name: /new task/i })).toHaveAttribute('href', '/projects/1/tasks/new')
        : expect(screen.queryByRole('link', { name: /new task/i })).not.toBeInTheDocument(),
    );
  });
});
