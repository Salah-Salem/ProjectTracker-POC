import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { server } from '../msw/server';
import { db } from '../msw/handlers';
import { renderApp } from '../render';
import { clearFakeHubCalls, fakeHub } from '../signalr';
import { TaskDetail } from 'features/tasks/TaskDetail';
import type { Comment } from 'lib/api/types';

/** Another user's comment, written straight into the service's data (as if posted from their browser). */
function postedElsewhere(taskId: number, id: number, content: string): void {
  const paul = db().comments[3][1].author;
  const at = '2026-12-07T10:00:00Z';
  const comment: Comment = { id, taskId, author: paul, content, createdAt: at, updatedAt: at, canEdit: false };
  (db().comments[taskId] ??= []).push(comment);
}

/** Counts the comment-list requests for one task. */
function countCommentFetches(taskId: number) {
  const counter = { count: 0 };
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'GET' && new URL(request.url).pathname.endsWith(`/tasks/${taskId}/comments`)) counter.count++;
  });
  return counter;
}

const watches = (method: 'WatchTask' | 'UnwatchTask', taskId: number) =>
  fakeHub().invocations.filter((i) => i.method === method && i.args[0] === taskId).length;

beforeEach(() => clearFakeHubCalls());
afterEach(() => server.events.removeAllListeners());

describe('Live comments on the task page', () => {
  it('shows a comment posted by another user without reloading', async () => {
    renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    expect(await screen.findByText('Started on this.')).toBeInTheDocument();
    // The page asked the service for this task's comment changes.
    await waitFor(() => expect(watches('WatchTask', 3)).toBe(1));

    postedElsewhere(3, 50, 'Deployed to staging.');
    fakeHub().push('CommentsChanged', 3);
    expect(await screen.findByText('Deployed to staging.')).toBeInTheDocument();
  });

  it('ignores changes on other tasks', async () => {
    renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await screen.findByText('Started on this.');
    await waitFor(() => expect(watches('WatchTask', 3)).toBe(1));
    const fetches = countCommentFetches(3);

    fakeHub().push('CommentsChanged', 7);
    await new Promise((r) => setTimeout(r, 50));
    expect(fetches.count).toBe(0);
  });

  it('rejoins after a reconnect and catches up on what was missed', async () => {
    renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await screen.findByText('Started on this.');
    await waitFor(() => expect(watches('WatchTask', 3)).toBe(1));

    // Posted while the socket was down: no push arrives, the reconnect refetches.
    postedElsewhere(3, 51, 'Posted while you were offline.');
    fakeHub().reconnect();
    expect(await screen.findByText('Posted while you were offline.')).toBeInTheDocument();
    // A reconnected socket is a new connection with no groups, so the task is joined again.
    expect(watches('WatchTask', 3)).toBe(2);
  });

  it('stops watching when the page closes', async () => {
    const { unmount } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await screen.findByText('Started on this.');
    await waitFor(() => expect(watches('WatchTask', 3)).toBe(1));

    unmount();
    expect(watches('UnwatchTask', 3)).toBe(1);
  });
});
