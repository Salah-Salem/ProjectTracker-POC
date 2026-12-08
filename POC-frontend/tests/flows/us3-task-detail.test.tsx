import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db } from '../msw/handlers';
import { renderApp, nav } from '../render';
import { TaskForm } from 'features/tasks/TaskForm';
import { TaskDetail } from 'features/tasks/TaskDetail';

// spec.md US3 AS2, AS4–AS9.
const task3 = () => db().tasks.find((t) => t.id === 3)!;

describe('US3 — create and edit', () => {
  it('creates a task with the right body and opens it', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${BFF}/projects/1/tasks`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...db().tasks[0], id: 77, key: 'WEB-11' }, { status: 201 });
      }),
    );
    const { user } = renderApp(<TaskForm mode="create" projectId={1} />, { role: 'pm', url: '/projects/1/tasks/new' });
    await user.type(await screen.findByLabelText(/^title/i), 'Build login');
    await user.selectOptions(await screen.findByLabelText(/^team/i), '1');
    await user.selectOptions(screen.getByLabelText(/^assignee/i), 'u-mem');
    await user.selectOptions(screen.getByLabelText(/^priority/i), 'High');
    await user.type(screen.getByLabelText(/estimate hours/i), '2');
    await user.type(screen.getByLabelText(/estimate minutes/i), '30');
    await user.type(screen.getByLabelText(/^labels/i), 'ui, login');
    await user.click(screen.getByRole('checkbox', { name: /allow self-assignment/i }));
    await user.click(screen.getByRole('button', { name: /create task/i }));
    await waitFor(() => expect(nav.url()).toBe('/tasks/77'));
    expect(body).toEqual({
      title: 'Build login',
      description: null,
      teamId: 1,
      priority: 'High',
      assigneeId: 'u-mem',
      startDate: null,
      dueDate: null,
      estimatedMinutes: 150,
      labels: ['ui', 'login'],
      allowSelfAssignment: true,
    });
  });

  it('validates title, the date range and the estimate on the client', async () => {
    const { user } = renderApp(<TaskForm mode="create" projectId={1} />, { role: 'pm', url: '/projects/1/tasks/new' });
    await screen.findByLabelText(/^title/i);
    await user.type(screen.getByLabelText(/^start date/i), '2026-12-10');
    await user.type(screen.getByLabelText(/^due date/i), '2026-12-01');
    await user.type(screen.getByLabelText(/estimate minutes/i), '75');
    await user.click(screen.getByRole('button', { name: /create task/i }));
    expect(await screen.findByText('This field is required.')).toBeInTheDocument();
    expect(screen.getByText('The start date must be on or before the end date.')).toBeInTheDocument();
    expect(screen.getByText('Enter whole hours and minutes (0–59).')).toBeInTheDocument();
  });

  it('edits with the version and shows a conflict that keeps the input', async () => {
    const { user } = renderApp(<TaskForm mode="edit" taskId={3} />, { role: 'pm', url: '/tasks/3/edit' });
    const title = await screen.findByLabelText(/^title/i);
    await waitFor(() => expect(title).toHaveValue('Task WEB-3'));
    await user.clear(title);
    await user.type(title, 'Renamed');
    task3().version = 4; // someone else saved meanwhile
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText(/someone else changed this item/i)).toBeInTheDocument();
    expect(title).toHaveValue('Renamed');
    await user.click(screen.getByRole('button', { name: /load latest/i }));
    await waitFor(() => expect(screen.queryByText(/someone else changed this item/i)).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(nav.url()).toBe('/tasks/3'));
    expect(task3().title).toBe('Renamed');
  });

  it('shows a permission message to a Member', async () => {
    renderApp(<TaskForm mode="edit" taskId={3} />, { role: 'member', url: '/tasks/3/edit' });
    expect(await screen.findByText("You don't have permission to do this.")).toBeInTheDocument();
  });
});

describe('US3 — task page', () => {
  it('shows every field, effort and the history oldest first', async () => {
    renderApp(<TaskDetail taskId={3} />, { url: '/tasks/3' });
    expect(await screen.findByRole('heading', { name: 'Task WEB-3' })).toBeInTheDocument();
    expect(screen.getByText('WEB-3')).toHaveAttribute('dir', 'ltr');
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText('Paul Manager', { selector: 'dd *, dd' })).toBeInTheDocument();
    expect(screen.getByText('2 h')).toBeInTheDocument(); // estimate 120 min
    const history = await screen.findByRole('list', { name: /history/i });
    const items = within(history).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/assigned/i);
    expect(items[1]).toHaveTextContent(/New.*Active/);
  });

  it('offers only allowed status targets to the assignee and records the change', async () => {
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    const select = screen.getByRole('combobox', { name: /new status/i });
    const values = within(select).getAllByRole('option').map((o) => o.getAttribute('value')).filter(Boolean);
    expect(values).toEqual(['Active', 'ToDo', 'Resolved']);
    expect(select).toHaveValue('Active');
    expect(screen.getByRole('option', { name: 'Active (current)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    await user.selectOptions(select, 'Resolved');
    await user.type(screen.getByLabelText(/^note/i), 'Ready for review');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(task3().status).toBe('Resolved'));
    expect(db().history[3].at(-1)).toMatchObject({ newValue: 'Resolved', note: 'Ready for review' });
    expect(await screen.findByText('Status changed.')).toBeInTheDocument();
  });

  it('lets the PM close out of workflow with an override and a confirmation', async () => {
    let sent: Record<string, unknown> = {};
    server.use(
      http.patch(`${BFF}/tasks/3/status`, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...task3(), status: 'Closed', version: 2 });
      }),
    );
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'pm', url: '/tasks/3' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /new status/i }), 'Closed');
    expect(screen.getByText(/outside the normal workflow/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close task/i }));
    await waitFor(() => expect(sent).toEqual({ status: 'Closed', override: true, version: 1 }));
  });

  it('lists only eligible assignees (TL: own team) and can unassign', async () => {
    const tl = renderApp(<TaskDetail taskId={3} />, { role: 'tl', url: '/tasks/3' });
    await tl.user.click(await screen.findByRole('button', { name: /change assignee/i }));
    const select = screen.getByRole('combobox', { name: /^assignee/i });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Unassigned', 'Tara Leader', 'Mona Member']);
    tl.unmount();

    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'pm', url: '/tasks/3' });
    await user.click(await screen.findByRole('button', { name: /change assignee/i }));
    const all = screen.getByRole('combobox', { name: /^assignee/i });
    expect(within(all).getAllByRole('option')).toHaveLength(5);
    await user.selectOptions(all, '');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(task3().assignee).toBeNull());
  });

  it('hides edit, archive, assign and override actions from a Member', async () => {
    renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await screen.findByRole('heading', { name: 'Task WEB-3' });
    await screen.findByRole('button', { name: /change status/i });
    expect(screen.queryByRole('link', { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^archive$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /change assignee/i })).not.toBeInTheDocument();
  });

  it('archives after confirmation (PM) and returns to the project', async () => {
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'pm', url: '/tasks/3' });
    expect(await screen.findByRole('link', { name: /^edit$/i })).toHaveAttribute('href', '/tasks/3/edit');
    await user.click(screen.getByRole('button', { name: /^archive$/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /archive task/i }));
    await waitFor(() => expect(nav.url()).toBe('/projects/1?tab=tasks'));
  });

  it('shows not-found for an unknown task', async () => {
    renderApp(<TaskDetail taskId={999} />, { url: '/tasks/999' });
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
  });
});

describe('US3 — comments', () => {
  it('adds a comment; edit and delete follow canEdit', async () => {
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    const own = (await screen.findByText('Started on this.')).closest('li') as HTMLElement;
    const other = screen.getByText('Thanks!').closest('li') as HTMLElement;
    expect(within(own).getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
    expect(within(own).getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
    expect(within(other).queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
    expect(within(other).queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/add a comment/i), 'Looks good');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    expect(await screen.findByText('Looks good')).toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('');

    await user.click(within(own).getByRole('button', { name: /^edit$/i }));
    const box = within(own).getByRole('combobox');
    await user.clear(box);
    await user.type(box, 'Started on this today.');
    await user.click(within(own).getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText('Started on this today.')).toBeInTheDocument();

    const ownAgain = screen.getByText('Started on this today.').closest('li') as HTMLElement;
    await user.click(within(ownAgain).getByRole('button', { name: /^delete$/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /delete comment/i }));
    await waitFor(() => expect(screen.queryByText('Started on this today.')).not.toBeInTheDocument());
  });

  it('mentions a project member picked from the @ list and shows them as a chip', async () => {
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await screen.findByText('Started on this.');
    const box = screen.getByLabelText(/add a comment/i);

    await user.type(box, 'Ping @ta');
    const list = await screen.findByRole('listbox', { name: /people to mention/i });
    // Only matching project members, never yourself.
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tara Leader']);
    await user.keyboard('{Enter}');
    expect(box).toHaveValue('Ping @Tara Leader ');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.type(box, 'and @');
    await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: 'Paul Manager' }));
    expect(box).toHaveValue('Ping @Tara Leader and @Paul Manager ');
    await user.type(box, 'please review');
    await user.click(screen.getByRole('button', { name: /post comment/i }));

    await waitFor(() => expect(db().comments[3].at(-1)?.content).toBe('Ping @[Tara Leader](u-tl) and @[Paul Manager](u-pm) please review'));
    const chip = await screen.findByText('@Tara Leader');
    expect(chip).toHaveAttribute('data-mention', 'u-tl');
    expect(box).toHaveValue('');
  });

  it('keeps existing mentions when editing a comment', async () => {
    db().comments[3][0].content = 'Hi @[Tara Leader](u-tl)';
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    const own = (await screen.findByText('@Tara Leader')).closest('li') as HTMLElement;
    await user.click(within(own).getByRole('button', { name: /^edit$/i }));
    const box = within(own).getByRole('combobox');
    expect(box).toHaveValue('Hi @Tara Leader');
    await user.type(box, ' thanks');
    await user.click(within(own).getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(db().comments[3][0].content).toBe('Hi @[Tara Leader](u-tl) thanks'));
  });

  it('lets the PM delete any comment', async () => {
    renderApp(<TaskDetail taskId={3} />, { role: 'pm', url: '/tasks/3' });
    const other = (await screen.findByText('Thanks!')).closest('li') as HTMLElement;
    await waitFor(() => expect(within(other).getByRole('button', { name: /^delete$/i })).toBeInTheDocument());
  });
});

describe('US3 — Arabic', () => {
  it('translates workflow names, keeps the key LTR and shows the conflict banner in Arabic', async () => {
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'pm', locale: 'ar', url: '/tasks/3' });
    expect((await screen.findAllByText('نشطة')).length).toBeGreaterThan(0);
    expect(screen.getByText('WEB-3')).toHaveAttribute('dir', 'ltr');
    await user.click(await screen.findByRole('button', { name: 'تغيير الحالة' }));
    task3().version = 9;
    await user.selectOptions(screen.getByRole('combobox', { name: 'الحالة الجديدة' }), 'Resolved');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('عدّل شخص آخر هذا العنصر. حمّل أحدث نسخة ثم حاول مرة أخرى.')).toBeInTheDocument();
  });
});
