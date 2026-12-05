import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db, fail } from '../msw/handlers';
import { NOW } from '../msw/fixtures';
import { renderApp, nav } from '../render';
import { TaskPage } from 'features/tasks/TaskPage';
import { MyTime } from 'features/time/MyTime';

// spec.md US5 AS1–AS6. The clock is fixed so the 7-day correction window is deterministic.
const realTz = process.env.TZ;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = realTz;
});

async function openDialog(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: /^log time$/i }));
  return screen.getByRole('dialog');
}

describe('US5 — log time from the task page', () => {
  it.each([
    ['UTC+14', 'Pacific/Kiritimati', '2026-12-05T23:30:00Z', '2026-12-05'],
    ['UTC−12', 'Etc/GMT+12', '2026-12-06T02:00:00Z', '2026-12-06'],
  ])('defaults the work date to the UTC date and caps it there (%s)', async (_n, tz, now, ymd) => {
    process.env.TZ = tz;
    vi.setSystemTime(new Date(now));
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    const dialog = await openDialog(user);
    const date = within(dialog).getByLabelText(/work date/i);
    expect(date).toHaveValue(ymd);
    expect(date).toHaveAttribute('max', ymd);
  });

  it('converts hours and minutes, and updates the logged time without a reload', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${BFF}/tasks/3/time-logs`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        const t = db().tasks.find((x) => x.id === 3)!;
        t.loggedMinutes += Number(body.durationMinutes);
        return HttpResponse.json({ ...db().timeLogs[0], ...body, id: 50 }, { status: 201 });
      }),
    );
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    expect(await screen.findByText('0 m', { selector: 'dd' })).toBeInTheDocument();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(/^hours/i), '1');
    await user.type(within(dialog).getByLabelText(/^minutes/i), '30');
    await user.type(within(dialog).getByLabelText(/^description/i), 'Pairing');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(body).toEqual({ workDate: '2026-12-05', durationMinutes: 90, description: 'Pairing' }));
    expect(await screen.findByText('1 h 30 m', { selector: 'dd' })).toBeInTheDocument();
  });

  it.each([
    ['0', '0'],
    ['25', '0'],
  ])('blocks %s h %s m on the client', async (h, m) => {
    let called = false;
    server.use(
      http.post(`${BFF}/tasks/3/time-logs`, () => {
        called = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(/^hours/i), h);
    await user.type(within(dialog).getByLabelText(/^minutes/i), m);
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    expect(await within(dialog).findByText('Enter between 1 minute and 24 hours.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('blocks a future date on the client', async () => {
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    const dialog = await openDialog(user);
    const date = within(dialog).getByLabelText(/work date/i);
    await user.clear(date);
    await user.type(date, '2026-12-06');
    await user.type(within(dialog).getByLabelText(/^minutes/i), '30');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    expect(await within(dialog).findByText("The date can't be in the future.")).toBeInTheDocument();
  });

  it.each([
    ['workDate', /work date/i, 'The work date can\'t be in the future.'],
    ['durationMinutes', /^minutes/i, "This value isn't valid."],
  ])('shows a service 400 on %s next to the field', async (key, label, text) => {
    server.use(fail('post', '/tasks/3/time-logs', 400, { errors: { [key]: ['Rejected by the service.'] } }));
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText(/^minutes/i), '30');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
  });

  it('lists the task entries with edit/delete only within the window', async () => {
    renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    const list = await screen.findByRole('list', { name: /time entries/i });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    const recent = within(list).getByText('Login form').closest('li') as HTMLElement;
    const old = within(list).getAllByRole('listitem').find((li) => li !== recent)!;
    expect(within(recent).getByRole('button', { name: /^edit$/i })).toBeInTheDocument();
    expect(within(old).queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();
    expect(within(old).queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
  });
});

describe('US5 — my time', () => {
  it('lists entries newest first with the total for the default 30-day range', async () => {
    renderApp(<MyTime />, { role: 'member', url: '/my/time' });
    const rows = await screen.findAllByRole('row', { name: /WEB-3/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('1 h 30 m');
    expect(rows[1]).toHaveTextContent('1 h');
    expect(screen.getByTestId('range-total')).toHaveTextContent('2 h 30 m');
    expect(screen.getByLabelText(/^from/i)).toHaveValue('2026-11-05');
    expect(screen.getByLabelText(/^to/i)).toHaveValue('2026-12-05');
  });

  it('changes the range through the URL and updates the total', async () => {
    const { user } = renderApp(<MyTime />, { role: 'member', url: '/my/time' });
    await screen.findAllByRole('row', { name: /WEB-3/ });
    const from = screen.getByLabelText(/^from/i);
    await user.clear(from);
    await user.type(from, '2026-12-01');
    await waitFor(() => expect(nav.url()).toBe('/my/time?from=2026-12-01'));
    await waitFor(() => expect(screen.getByTestId('range-total')).toHaveTextContent('1 h 30 m'));
    expect(screen.getAllByRole('row', { name: /WEB-3/ })).toHaveLength(1);
  });

  it('edits an entry in the window and deletes after confirmation', async () => {
    const { user } = renderApp(<MyTime />, { role: 'member', url: '/my/time' });
    const [recent, old] = await screen.findAllByRole('row', { name: /WEB-3/ });
    expect(within(old).queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument();

    await user.click(within(recent).getByRole('button', { name: /^edit$/i }));
    const dialog = screen.getByRole('dialog');
    const minutes = within(dialog).getByLabelText(/^minutes/i);
    expect(minutes).toHaveValue(30);
    await user.clear(minutes);
    await user.type(minutes, '45');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(db().timeLogs.find((l) => l.id === 1)!.durationMinutes).toBe(105));

    await user.click(within(screen.getAllByRole('row', { name: /WEB-3/ })[0]).getByRole('button', { name: /^delete$/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /delete entry/i }));
    await waitFor(() => expect(db().timeLogs.some((l) => l.id === 1)).toBe(false));
  });

  it('shows an empty state for a range without entries', async () => {
    renderApp(<MyTime />, { role: 'admin', url: '/my/time' });
    expect(await screen.findByText('No time logged in this range')).toBeInTheDocument();
  });
});

describe('US5 — Arabic', () => {
  it('translates duration units and keeps Western digits', async () => {
    renderApp(<MyTime />, { role: 'member', locale: 'ar', url: '/my/time' });
    await waitFor(() => expect(screen.getByTestId('range-total')).toHaveTextContent('2 س 30 د'));
    expect(document.body.textContent).not.toMatch(/[٠-٩]/);
  });
});
