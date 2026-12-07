import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF } from '../msw/handlers';
import { renderApp } from '../render';
import { ProjectList } from 'features/projects/ProjectList';
import { ProjectForm } from 'features/projects/ProjectForm';
import { TaskDetail } from 'features/tasks/TaskDetail';
import { TaskPage } from 'features/tasks/TaskPage';
import { SignInForm } from 'features/auth/SignInForm';

// T114: with the service unreachable, lists offer Retry and mutations say nothing was saved.
const NOTHING_SAVED = 'The service is unavailable right now. Nothing was saved.';
const down = (method: 'get' | 'post' | 'patch', path: string) => http[method](`${BFF}${path}`, () => HttpResponse.error());

describe('Cross-cutting — network failure', () => {
  it('shows an error state with Retry on a list, and Retry recovers', async () => {
    server.use(down('get', '/projects'));
    const { user } = renderApp(<ProjectList />, { url: '/projects' });
    expect(await screen.findByText("We couldn't load this.", {}, { timeout: 5000 })).toBeInTheDocument();
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('WEB')).toBeInTheDocument();
  }, 10_000);

  it('keeps the form input and says nothing was saved (create project)', async () => {
    server.use(down('post', '/projects'));
    const { user } = renderApp(<ProjectForm />, { url: '/projects/new' });
    await user.type(await screen.findByLabelText(/^name/i), 'Mobile app');
    await user.selectOptions(await screen.findByLabelText(/project manager/i), 'u-pm');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText(NOTHING_SAVED)).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('Mobile app');
  });

  it('says nothing was saved for a status change', async () => {
    server.use(down('patch', '/tasks/3/status'));
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await user.click(await screen.findByRole('button', { name: /change status/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /new status/i }), 'Resolved');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(NOTHING_SAVED)).toBeInTheDocument();
  });

  it('says nothing was saved for a comment and keeps its text', async () => {
    server.use(down('post', '/tasks/3/comments'));
    const { user } = renderApp(<TaskDetail taskId={3} />, { role: 'member', url: '/tasks/3' });
    await user.type(await screen.findByLabelText(/add a comment/i), 'Looks good');
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    expect(await screen.findByText(NOTHING_SAVED)).toBeInTheDocument();
    expect(screen.getByLabelText(/add a comment/i)).toHaveValue('Looks good');
  });

  it('says nothing was saved when logging time', async () => {
    server.use(down('post', '/tasks/3/time-logs'));
    const { user } = renderApp(<TaskPage taskId={3} />, { role: 'member', url: '/tasks/3' });
    await user.click(await screen.findByRole('button', { name: /^log time$/i }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^minutes/i), '30');
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));
    expect(await within(dialog).findByText(NOTHING_SAVED)).toBeInTheDocument();
  });

  it('reports an unreachable service on sign-in instead of bad credentials', async () => {
    server.use(http.post('http://localhost:3000/bff/auth/login', () => HttpResponse.error()));
    const { user } = renderApp(<SignInForm />, { url: '/sign-in' });
    await user.type(screen.getByLabelText(/email/i), 'a@example.test');
    await user.type(screen.getByLabelText(/^password/i), 'x');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_SAVED));
    expect(screen.queryByText(/incorrect/i)).not.toBeInTheDocument();
  });
});
