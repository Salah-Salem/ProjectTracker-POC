import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../msw/server';
import { BFF, db } from '../msw/handlers';
import { renderApp } from '../render';
import { Profile } from 'features/profile/Profile';
import { NotificationBell } from 'features/notifications/NotificationBell';
import { LanguageSwitcher } from 'components/shell/LanguageSwitcher';
import type { Notification } from 'lib/api/types';
import { formatDate } from 'lib/dates';

const mona = () => db().users.find((u) => u.id === 'u-mem')!;

const notification = (over: Partial<Notification>): Notification => ({
  id: 1,
  type: 'TaskAssigned',
  title: 'WEB-3 assigned to you',
  message: 'You were assigned WEB-3 "Login form" in Website.',
  relatedEntityType: 'Task',
  relatedEntityId: 3,
  actionRoute: '/tasks/3',
  createdAt: '2026-12-05T09:00:00Z',
  readAt: null,
  data: null,
  ...over,
});

function serveInbox(items: Notification[]) {
  server.use(
    http.get(`${BFF}/notifications`, () => HttpResponse.json({ items, page: 1, pageSize: 20, totalCount: items.length, unreadCount: items.length })),
    http.get(`${BFF}/notifications/unread-count`, () => HttpResponse.json({ count: items.length })),
  );
}

describe('Arabic name on the profile', () => {
  it('saves the Arabic first and last name, typed right-to-left', async () => {
    const { user } = renderApp(<Profile />, { url: '/profile', role: 'member' });
    const details = await screen.findByRole('region', { name: 'Personal details' });
    const first = within(details).getByLabelText(/First name \(Arabic\)/);
    expect(first).toHaveAttribute('dir', 'rtl');
    await user.type(first, 'منى');
    await user.type(within(details).getByLabelText(/Last name \(Arabic\)/), 'سالم');
    await user.click(within(details).getByRole('button', { name: 'Save details' }));

    expect(await screen.findByText('Your details were saved.')).toBeInTheDocument();
    expect(mona()).toMatchObject({ firstName: 'Mona', firstNameAr: 'منى', lastNameAr: 'سالم' });
  });
});

describe('Site language is remembered for emails', () => {
  it('saves the new language on the account when a signed-in user switches', async () => {
    const { user } = renderApp(<LanguageSwitcher remember />, { role: 'member' });
    await user.click(screen.getByRole('button', { name: /العربية/ }));
    await waitFor(() => expect(mona().preferredLanguage).toBe('ar'));
  });
});

describe('Notifications in the reader’s language', () => {
  it('builds the text from the type and data, with Arabic names, statuses and dates', async () => {
    serveInbox([
      notification({ id: 1, type: 'TaskMentioned', data: { taskKey: 'WEB-3', taskTitle: 'Login form', actor: 'Paul Manager', 'actor.ar': 'بول', snippet: 'please check' } }),
      notification({ id: 2, type: 'TaskStatusChanged', data: { taskKey: 'WEB-3', taskTitle: 'Login form', from: 'Active', to: 'Resolved' } }),
      notification({ id: 3, type: 'TaskDueDateChanged', data: { taskKey: 'WEB-3', taskTitle: 'Login form', from: '', to: '2026-12-24' } }),
    ]);
    const { user } = renderApp(<NotificationBell />, { role: 'member', locale: 'ar' });
    await user.click(await screen.findByRole('button', { name: /الإشعارات/ }));

    expect(await screen.findByText('أشار إليك بول في المهمة WEB-3: please check')).toBeInTheDocument();
    expect(screen.getByText('انتقلت المهمة WEB-3 «Login form» من نشطة إلى منجزة.')).toBeInTheDocument();
    expect(screen.getByText(`تغيّر موعد استحقاق المهمة WEB-3 من بدون تاريخ إلى ${formatDate('2026-12-24', 'ar')}.`)).toBeInTheDocument();
  });

  it('uses the English names and statuses in English', async () => {
    serveInbox([notification({ id: 2, type: 'TaskStatusChanged', data: { taskKey: 'WEB-3', taskTitle: 'Login form', from: 'Active', to: 'Resolved' } })]);
    const { user } = renderApp(<NotificationBell />, { role: 'member' });
    await user.click(await screen.findByRole('button', { name: /notifications/i }));
    expect(await screen.findByText('WEB-3 is Resolved')).toBeInTheDocument();
    expect(screen.getByText('WEB-3 “Login form” moved from Active to Resolved.')).toBeInTheDocument();
  });

  it('falls back to the stored English text, marked as English, for notifications without data', async () => {
    serveInbox([notification({ data: null })]);
    const { user } = renderApp(<NotificationBell />, { role: 'member', locale: 'ar' });
    await user.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    const title = await screen.findByText('WEB-3 assigned to you');
    expect(title).toHaveAttribute('lang', 'en');
    expect(title).toHaveAttribute('dir', 'ltr');
  });
});
