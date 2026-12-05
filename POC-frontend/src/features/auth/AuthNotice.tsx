import Link from 'next/link';
import type { ReactNode } from 'react';

type Action = { href: string; label: ReactNode };

/** A result panel for the public account pages: confirmation, invalid link, success. */
export function AuthNotice({ title, body, actions, tone = 'info' }: { title: ReactNode; body?: ReactNode; actions: Action[]; tone?: 'info' | 'error' }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{title}</h1>
      {body && <p className="text-sm text-gray-600 dark:text-gray-400">{body}</p>}
      <div className="flex flex-wrap gap-3">
        {actions.map((a, i) => (
          <Link
            key={a.href}
            href={a.href}
            className={
              i === 0
                ? 'rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600 dark:bg-brand-400 dark:hover:bg-brand-300'
                : 'rounded-xl px-4 py-2.5 text-sm font-medium text-brand-500 hover:underline dark:text-brand-200'
            }
          >
            {a.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
