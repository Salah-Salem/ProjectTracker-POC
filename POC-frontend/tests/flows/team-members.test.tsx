import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db, problem } from '../msw/handlers';
import { people } from '../msw/fixtures';
import { renderApp } from '../render';
import { TeamDetail } from 'features/teams/TeamDetail';

// Team members: removing one also removes them from the project (Admin/PM only); one team per project.
const workload = (user: (typeof people)[keyof typeof people]) => ({ user, openTasks: 1, estimatedMinutes: 60, loggedMinutes: 30 });

function stubTeam() {
  const team = db().teams[0]; // "Frontend" in project 1, led by Tara; Mona is a member
  const calls: string[] = [];
  server.use(
    http.get(`${BFF}/teams/1`, () => HttpResponse.json({ ...team, members: [workload(people.tl), workload(people.member)] })),
    http.get(`${BFF}/users/assignable`, () => HttpResponse.json(db().members[1])),
    http.delete(`${BFF}/teams/1/members/:userId`, ({ request, params }) => {
      const url = new URL(request.url);
      calls.push(`${params.userId}${url.search}`);
      if (url.searchParams.get('openTasks') !== 'unassign')
        return problem(409, {
          title: 'Conflict',
          detail: 'The member has 1 open task(s); reassign them or pass openTasks=unassign.',
          openTasks: [{ id: 3, key: 'WEB-3', title: 'Build login' }],
        });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

describe('Team members', () => {
  it('warns that removal also leaves the project, lists open tasks, then unassigns them on confirm', async () => {
    const calls = stubTeam();
    const { user } = renderApp(<TeamDetail teamId={1} />, { role: 'pm', url: '/teams/1' });

    await user.click(await screen.findByRole('button', { name: 'Remove Mona Member from the team' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/also be removed from the project/i)).toBeInTheDocument();

    // First confirm: the service refuses and lists the open tasks.
    await user.click(within(dialog).getByRole('button', { name: /^remove$/i }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('1 open task');
    expect(alert).toHaveTextContent('WEB-3');

    // Second confirm unassigns them.
    await user.click(within(dialog).getByRole('button', { name: /unassign tasks and remove/i }));
    await waitFor(() => expect(calls).toEqual(['u-mem', 'u-mem?openTasks=unassign']));
    expect(await screen.findByText('Mona Member removed from the team and the project.')).toBeInTheDocument();
  });

  it("lets the team's leader add members but not remove them", async () => {
    stubTeam();
    renderApp(<TeamDetail teamId={1} />, { role: 'tl', url: '/teams/1' });
    expect(await screen.findByRole('button', { name: /add member/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove .* from the team/i })).not.toBeInTheDocument();
  });

  it('does not offer people who are already on another team of the project', async () => {
    db().teams.push({ id: 3, projectId: 1, name: 'Backend', description: null, teamLeader: null, memberCount: 1, isArchived: false, version: 1 });
    db().members[1].find((m) => m.user.id === people.other.id)!.teams = [{ id: 3, name: 'Backend' }];
    stubTeam();
    const { user } = renderApp(<TeamDetail teamId={1} />, { role: 'pm', url: '/teams/1' });

    await user.click(await screen.findByRole('button', { name: /add member/i }));
    const select = await screen.findByRole('combobox');
    // Option labels are "Name · Role".
    const names = within(select).getAllByRole('option').map((o) => o.textContent?.split(' · ')[0]);
    expect(names).toContain(people.pm.displayName);
    expect(names).not.toContain(people.other.displayName); // on "Backend"
  });
});
