'use client';

import { useTranslations } from 'next-intl';
import type { Notification } from 'lib/api/types';
import { useFormat } from 'lib/use-format';

export type NotificationText = { title: string; message: string; translated: boolean };

const DATE_CHANGES = new Set(['TaskDueDateChanged']);

/**
 * Shows a notification in the site's language: the sentence comes from `notifications.types.{type}` and the values
 * from `data` (names use their Arabic variant in Arabic, statuses are translated, dates formatted). Notifications
 * without data (created before it existed) or of an unknown type fall back to the stored English text.
 */
export function useNotificationText(): (n: Notification) => NotificationText {
  const t = useTranslations('notifications.types');
  const tn = useTranslations('notifications');
  const te = useTranslations('enums');
  const fmt = useFormat();

  return (n) => {
    const data = n.data;
    if (!data || !t.has(`${n.type}.title`)) return { title: n.title, message: n.message, translated: false };

    const pick = (key: string) => (fmt.locale !== 'en' && data[`${key}.${fmt.locale}`]) || data[key] || '';
    const date = (ymd: string | undefined) => (ymd ? fmt.date(ymd) : tn('noDate'));
    const statusGroup = n.relatedEntityType === 'Project' ? 'projectStatus' : 'taskStatus';
    const status = (value: string | undefined) => (value && te.has(`${statusGroup}.${value}`) ? te(`${statusGroup}.${value}`) : (value ?? ''));
    const change = (key: 'from' | 'to') => (DATE_CHANGES.has(n.type) ? date(data[key]) : status(data[key]));

    const values = {
      taskKey: pick('taskKey'),
      taskTitle: pick('taskTitle'),
      projectKey: pick('projectKey'),
      projectName: pick('projectName'),
      teamName: pick('teamName'),
      actor: pick('actor'),
      snippet: pick('snippet'),
      from: change('from'),
      to: change('to'),
      dueDate: date(data.dueDate),
    };
    return { title: t(`${n.type}.title`, values), message: t(`${n.type}.message`, values), translated: true };
  };
}
