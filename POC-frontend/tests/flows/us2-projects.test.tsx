import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db, fail } from '../msw/handlers';
import { renderApp, nav } from '../render';
import { ProjectList } from 'features/projects/ProjectList';
import { ProjectForm } from 'features/projects/ProjectForm';
import { ProjectDetail } from 'features/projects/ProjectDetail';

// spec.md US2 AS1–AS8.
describe('US2 — project list', () => {
  it('lists visible projects with key and status badge', async () => {
    renderApp(<ProjectList />, { url: '/projects' });
    const row = (await screen.findByText('Website')).closest('[data-row]') as HTMLElement;
    expect(within(row).getByText('WEB')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Operations')).toBeInTheDocument();
  });

  it('keeps search and status in the URL and filters', async () => {
    const { user } = renderApp(<ProjectList />, { url: '/projects' });
    await screen.findByText('Website');
    await user.type(screen.getByRole('searchbox', { name: /search projects/i }), 'oper');
    await waitFor(() => expect(nav.url()).toBe('/projects?search=oper'));
    await waitFor(() => expect(screen.queryByText('Website')).not.toBeInTheDocument());
    expect(screen.getByText('Operations')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /status/i }), 'OnHold');
    await waitFor(() => expect(nav.url()).toBe('/projects?search=oper&status=OnHold'));
    expect(await screen.findByText('No projects found')).toBeInTheDocument();
  });

  it('reads filters and page from the URL', async () => {
    db().projects.push(
      ...Array.from({ length: 25 }, (_, i) => ({ ...db().projects[0], id: 100 + i, key: `P${i}`, name: `Bulk ${i}` })),
    );
    const { user } = renderApp(<ProjectList />, { url: '/projects?page=2' });
    expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /previous/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects'));
  });

  it('shows "New project" only to Admin', async () => {
    const admin = renderApp(<ProjectList />, { url: '/projects' });
    expect(await screen.findByRole('link', { name: /new project/i })).toHaveAttribute('href', '/projects/new');
    admin.unmount();
    renderApp(<ProjectList />, { role: 'pm', url: '/projects' });
    await screen.findByText('Website');
    expect(screen.queryByRole('link', { name: /new project/i })).not.toBeInTheDocument();
  });

  it('a PM sees only their projects', async () => {
    renderApp(<ProjectList />, { role: 'pm', url: '/projects' });
    await screen.findByText('Website');
    expect(screen.queryByText('Operations')).not.toBeInTheDocument();
  });

  it('shows an error state with Retry', async () => {
    server.use(fail('get', '/projects', 503));
    renderApp(<ProjectList />, { url: '/projects' });
    // One automatic retry (research R4) happens first.
    expect(await screen.findByRole('button', { name: /retry/i }, { timeout: 4000 })).toBeInTheDocument();
  });
});

describe('US2 — create project', () => {
  async function fill(user: ReturnType<typeof renderApp>['user'], description = '') {
    await user.type(await screen.findByLabelText(/^name/i), 'Mobile app');
    if (description) await user.type(screen.getByLabelText(/^description/i), description);
    await user.selectOptions(await screen.findByLabelText(/project manager/i), 'u-pm');
    await user.click(screen.getByRole('button', { name: /create project/i }));
  }

  it('asks only for name, description and manager (no key, priority or dates)', async () => {
    renderApp(<ProjectForm />, { url: '/projects/new' });
    await screen.findByLabelText(/^name/i);
    expect(screen.queryByLabelText(/^key/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^priority/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/start date/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/target end date/i)).not.toBeInTheDocument();
  });

  it('lists only active ProjectManager users as managers', async () => {
    let query = '';
    server.use(
      http.get(`${BFF}/users`, ({ request }) => {
        query = new URL(request.url).search;
        return HttpResponse.json({ items: [db().users.find((u) => u.id === 'u-pm')], page: 1, pageSize: 100, totalCount: 1 });
      }),
    );
    renderApp(<ProjectForm />, { url: '/projects/new' });
    const select = await screen.findByLabelText(/project manager/i);
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(2));
    const params = new URLSearchParams(query);
    expect(params.get('role')).toBe('ProjectManager');
    expect(params.get('isActive')).toBe('true');
    expect(Number(params.get('pageSize'))).toBeLessThanOrEqual(100);
  });

  it('creates a project and goes to its page', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${BFF}/projects`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...db().projects[0], ...body, id: 42, key: 'P42' }, { status: 201 });
      }),
    );
    const { user } = renderApp(<ProjectForm />, { url: '/projects/new' });
    await fill(user, 'Phone client');
    await waitFor(() => expect(nav.url()).toBe('/projects/42'));
    expect(body).toEqual({ name: 'Mobile app', description: 'Phone client', projectManagerId: 'u-pm' });
  });

  it('shows a live character count for the description', async () => {
    const { user } = renderApp(<ProjectForm />, { url: '/projects/new' });
    await user.type(await screen.findByLabelText(/^description/i), 'abc');
    expect(screen.getByText('3 / 500 characters')).toBeInTheDocument();
  });

  it('rejects a description over 500 characters on the client', async () => {
    let posted = false;
    server.use(
      http.post(`${BFF}/projects`, () => {
        posted = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const { user } = renderApp(<ProjectForm />, { url: '/projects/new' });
    await user.type(await screen.findByLabelText(/^name/i), 'Mobile app');
    const description = screen.getByLabelText(/^description/i);
    await user.click(description);
    await user.paste('a'.repeat(501));
    await user.selectOptions(await screen.findByLabelText(/project manager/i), 'u-pm');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText('Use at most 500 characters.')).toBeInTheDocument();
    expect(description).toHaveAttribute('aria-invalid', 'true');
    expect(posted).toBe(false);
    expect(nav.url()).toBe('/projects/new');
  });

  it('shows a permission message to non-Admins', async () => {
    renderApp(<ProjectForm />, { role: 'pm', url: '/projects/new' });
    expect(await screen.findByText("You don't have permission to do this.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create project/i })).not.toBeInTheDocument();
  });
});

describe('US2 — project detail', () => {
  it('shows overview, manager, members and effort', async () => {
    renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1' });
    expect(await screen.findByRole('heading', { name: /website/i })).toBeInTheDocument();
    expect(screen.getAllByText('Paul Manager').length).toBeGreaterThan(0);
    expect(await screen.findByText('Mona Member')).toBeInTheDocument();
    expect(screen.getByText('10 h')).toBeInTheDocument(); // estimated 600 min
    expect(screen.getByText('2 h 30 m')).toBeInTheDocument(); // logged 150 min
  });

  it('shows the time tab only to those who can see the summary', async () => {
    const { user, unmount } = renderApp(<ProjectDetail projectId={1} />, { role: 'pm', url: '/projects/1' });
    await user.click(await screen.findByRole('tab', { name: /time/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=time'));
    expect(await screen.findByText('WEB-3')).toBeInTheDocument();
    unmount();

    renderApp(<ProjectDetail projectId={1} />, { role: 'member', url: '/projects/1' });
    await screen.findByRole('heading', { name: /website/i });
    expect(screen.queryByRole('tab', { name: /time/i })).not.toBeInTheDocument();
  });

  it('offers only the allowed status targets and changes status', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { role: 'pm', url: '/projects/1' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    const select = await screen.findByRole('combobox', { name: /new status/i });
    const options = within(select).getAllByRole('option').map((o) => o.getAttribute('value')).filter(Boolean);
    expect(options).toEqual(['Active', 'OnHold', 'Resolved', 'Closed']);
    expect(select).toHaveValue('Active');
    expect(screen.getByRole('option', { name: 'Active (current)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(screen.queryByLabelText(/admin override/i)).not.toBeInTheDocument();
    await user.selectOptions(select, 'OnHold');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(db().projects[0].status).toBe('OnHold'));
    expect(await screen.findByText('Status changed.')).toBeInTheDocument();
  });

  it('offers the Admin override only when closing', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    const select = await screen.findByRole('combobox', { name: /new status/i });
    await user.selectOptions(select, 'OnHold');
    expect(screen.queryByLabelText(/admin override/i)).not.toBeInTheDocument();
    await user.selectOptions(select, 'Closed');
    expect(screen.getByLabelText(/admin override/i)).toBeInTheDocument();
  });

  it('shows a conflict banner that keeps the choice and offers Load latest', async () => {
    const { user } = renderApp(<ProjectDetail projectId={1} />, { role: 'pm', url: '/projects/1' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    db().projects[0].version = 7; // someone else saved
    const select = await screen.findByRole('combobox', { name: /new status/i });
    await user.selectOptions(select, 'Resolved');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/someone else changed this item/i)).toBeInTheDocument();
    expect(select).toHaveValue('Resolved');
    await user.click(screen.getByRole('button', { name: /load latest/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(db().projects[0].status).toBe('Resolved'));
  });

  it('archive is Admin-only, confirmed, and makes the project read-only', async () => {
    const pm = renderApp(<ProjectDetail projectId={1} />, { role: 'pm', url: '/projects/1' });
    await screen.findByRole('heading', { name: /website/i });
    expect(screen.queryByRole('button', { name: /^archive$/i })).not.toBeInTheDocument();
    pm.unmount();

    const { user } = renderApp(<ProjectDetail projectId={1} />, { url: '/projects/1' });
    await user.click(await screen.findByRole('button', { name: /^archive$/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/final/i);
    await user.click(within(dialog).getByRole('button', { name: /archive project/i }));
    expect(await screen.findByText(/this project is archived/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /change status/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^archive$/i })).not.toBeInTheDocument();
  });

  it('shows not-found for a project the user cannot see', async () => {
    renderApp(<ProjectDetail projectId={2} />, { role: 'member', url: '/projects/2' });
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to projects/i })).toHaveAttribute('href', '/projects');
  });
});

describe('US2 — Arabic', () => {
  it('shows the status badge and the description limit in Arabic', async () => {
    const list = renderApp(<ProjectList />, { locale: 'ar', url: '/projects' });
    const row = (await screen.findByText('Website')).closest('[data-row]') as HTMLElement;
    expect(within(row).getByText('نشط')).toBeInTheDocument();
    list.unmount();

    const { user } = renderApp(<ProjectForm />, { locale: 'ar', url: '/projects/new' });
    await user.type(await screen.findByLabelText(/^الاسم/), 'تطبيق');
    expect(screen.queryByLabelText(/^الرمز/)).not.toBeInTheDocument();
    await user.click(screen.getByLabelText(/^الوصف/));
    await user.paste('ا'.repeat(501));
    await user.selectOptions(await screen.findByLabelText(/مدير المشروع/), 'u-pm');
    await user.click(screen.getByRole('button', { name: 'إنشاء المشروع' }));
    expect(await screen.findByText(/500/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/at most 500/i);
  });
});
