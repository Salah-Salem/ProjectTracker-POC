import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db } from '../msw/handlers';
import { nav, renderApp } from '../render';
import { Dashboard } from 'features/dashboard/Dashboard';

// ApexCharts needs a real canvas; the stub records exactly what each chart was given.
vi.mock('components/charts/Apex', () => ({
  ApexChart: (props: { type: string; series: { name: string; data: number[] }[]; options: { xaxis?: { categories?: string[] } } }) => (
    <pre data-testid="apex" data-type={props.type}>
      {JSON.stringify({ labels: props.options.xaxis?.categories, series: props.series })}
    </pre>
  ),
}));

/** The chart section with this heading, and what its chart received. */
async function chart(name: string) {
  const section = (await screen.findByRole('heading', { name, level: 2 })).closest('section')!;
  const pre = await within(section as HTMLElement).findByTestId('apex');
  return { section: section as HTMLElement, data: JSON.parse(pre.textContent!) as { labels: string[]; series: { name: string; data: number[] }[] } };
}

/** Records the query string of every dashboard request. */
function recordRequests() {
  const seen: { endpoint: string; params: URLSearchParams }[] = [];
  server.events.on('request:start', ({ request }) => {
    const u = new URL(request.url);
    const m = u.pathname.match(/\/bff\/api\/dashboard\/(.+)$/);
    if (m) seen.push({ endpoint: m[1], params: u.searchParams });
  });
  return seen;
}

afterEach(() => server.events.removeAllListeners());

describe('US7 — dashboard', () => {
  it('renders the summary values unchanged, with Blocked shown separately', async () => {
    renderApp(<Dashboard />, { url: '/dashboard' });
    expect(await screen.findByTestId('card-tasks')).toHaveTextContent('11');
    expect(screen.getByTestId('card-projects')).toHaveTextContent('2');
    expect(screen.getByTestId('card-overdue')).toHaveTextContent('1');
    expect(screen.getByTestId('card-assigned')).toHaveTextContent('3');
    const tasks = screen.getByTestId('card-tasks').closest('a, div.flex')!.parentElement!;
    const blocked = within(tasks).getByText('Blocked').nextElementSibling;
    expect(blocked).toHaveTextContent('1');
    expect(screen.getByText('Showing: All projects')).toBeInTheDocument();
    // Managers get the personal panel too: their own logged time and deadlines.
    expect(screen.getByTestId('card-logged')).toHaveTextContent('2 h 30 m');
    expect(screen.getByRole('heading', { name: 'Due in the next 7 days' })).toBeInTheDocument();
  });

  it('passes every chart the service labels and series unchanged (enum labels translated)', async () => {
    renderApp(<Dashboard />, { url: '/dashboard' });
    const status = await chart('Tasks by status');
    expect(status.data.labels).toEqual(['New', 'Active', 'Resolved', 'Closed', 'Blocked']);
    expect(status.data.series).toEqual([{ name: 'Tasks', data: [4, 5, 1, 1, 1] }]);

    const projects = await chart('Projects by status');
    expect(projects.data.labels).toEqual(['New', 'Active', 'On hold', 'Resolved', 'Closed']);
    expect(projects.data.series[0].data).toEqual(db().charts['projects-by-status'].series[0].values);

    const effort = await chart('Estimated vs. logged effort');
    expect(effort.data).toEqual({ labels: ['WEB', 'OPS'], series: [{ name: 'Estimated', data: [600, 0] }, { name: 'Logged', data: [150, 0] }] });

    const workload = await chart('Workload');
    expect(workload.data.labels).toEqual(['Mona Member', 'Tara Leader']);
    expect((await chart('Overdue by project')).data.series).toEqual([{ name: 'Overdue tasks', data: [1, 0] }]);
    expect(screen.queryByRole('heading', { name: 'My logged time' })).not.toBeInTheDocument();
  });

  it('offers a table view of the same data', async () => {
    const { user } = renderApp(<Dashboard />, { url: '/dashboard' });
    const { section } = await chart('Tasks by priority');
    await user.click(within(section).getByRole('button', { name: 'Show table' }));
    const table = within(section).getByRole('table');
    expect(within(table).getByRole('rowheader', { name: 'Medium' }).nextElementSibling).toHaveTextContent('11');
  });

  it('shows Member scope with deadlines and logged time, and hides manager-only charts', async () => {
    const seen = recordRequests();
    db().summary = {
      ...db().summary,
      scope: 'Personal',
      loggedMinutesInRange: 150,
      upcomingDeadlines: [db().tasks.find((t) => t.status === 'InProgress')!],
    };
    renderApp(<Dashboard />, { url: '/dashboard', role: 'member' });
    expect(await screen.findByTestId('card-logged')).toHaveTextContent('2 h 30 m');
    expect(screen.getByRole('heading', { name: 'Due in the next 7 days' })).toBeInTheDocument();
    expect(screen.queryByTestId('card-projects')).not.toBeInTheDocument();
    await chart('My logged time');
    await chart('Tasks by status');
    for (const hidden of ['Workload', 'Estimated vs. logged effort', 'Overdue by project', 'Projects by status']) {
      expect(screen.queryByRole('heading', { name: hidden })).not.toBeInTheDocument();
    }
    expect(seen.map((s) => s.endpoint)).not.toContain('workload');
  });

  it('writes filters to the URL, sends them to every request, and clears them in one action', async () => {
    const seen = recordRequests();
    const { user } = renderApp(<Dashboard />, { url: '/dashboard' });
    await chart('Tasks by status');
    await user.selectOptions(screen.getByLabelText('Project'), '1');
    await waitFor(() => expect(nav.url()).toBe('/dashboard?projectId=1'));
    await user.selectOptions(screen.getByLabelText('Priority'), 'High');
    await waitFor(() => expect(nav.url()).toBe('/dashboard?projectId=1&priority=High'));

    await waitFor(() => {
      const filtered = seen.filter((s) => s.params.get('projectId') === '1' && s.params.get('priority') === 'High').map((s) => s.endpoint);
      expect(new Set(filtered)).toEqual(
        new Set(['summary', 'projects-by-status', 'tasks-by-status', 'tasks-by-priority', 'workload', 'effort', 'overdue-by-project']),
      );
    });
    const chips = screen.getByRole('group', { name: 'Active filters' });
    expect(within(chips).getByText('Priority: High')).toBeInTheDocument();
    await user.click(within(chips).getByRole('button', { name: 'Clear all' }));
    await waitFor(() => expect(nav.url()).toBe('/dashboard'));
    expect(screen.queryByRole('group', { name: 'Active filters' })).not.toBeInTheDocument();
  });

  it('shows an empty state for a chart with no data', async () => {
    server.use(http.get(`${BFF}/dashboard/workload`, () => HttpResponse.json({ labels: [], series: [{ name: 'Open tasks', values: [] }] })));
    renderApp(<Dashboard />, { url: '/dashboard' });
    const section = (await screen.findByRole('heading', { name: 'Workload', level: 2 })).closest('section')!;
    expect(await within(section as HTMLElement).findByText('Nothing to show yet')).toBeInTheDocument();
    expect(within(section as HTMLElement).queryByTestId('apex')).not.toBeInTheDocument();
  });

  it('links the Overdue and Assigned to me cards to task lists', async () => {
    renderApp(<Dashboard />, { url: '/dashboard?projectId=1' });
    expect((await screen.findByTestId('card-assigned')).closest('a')).toHaveAttribute('href', '/my/tasks');
    const overdue = screen.getByTestId('card-overdue').closest('a')!.getAttribute('href')!;
    const u = new URL(overdue, 'http://x');
    expect(u.pathname).toBe('/projects/1');
    expect(u.searchParams.get('tab')).toBe('tasks');
    expect(u.searchParams.getAll('status')).not.toContain('Closed');
    expect(u.searchParams.get('dueTo')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('translates card and chart titles and enum labels in Arabic', async () => {
    renderApp(<Dashboard />, { url: '/dashboard', locale: 'ar' });
    expect(await screen.findByRole('heading', { name: 'لوحة المعلومات', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'المهام', level: 2 })).toBeInTheDocument();
    const status = await chart('المهام حسب الحالة');
    // RTL: categories read right-to-left, so the order is reversed.
    expect(status.data.labels).toEqual(['متوقفة', 'مغلقة', 'منجزة', 'نشطة', 'جديدة']);
    expect(status.data.series[0]).toEqual({ name: 'المهام', data: [1, 1, 1, 5, 4] });
    const priority = await chart('المهام حسب الأولوية');
    expect(priority.data.labels).not.toContain('Medium');
  });
});
