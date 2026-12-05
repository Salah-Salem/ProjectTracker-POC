import type { ReactNode } from 'react';
import { Card } from 'components/ui';

/** A titled card on the profile page, exposed as a labelled region. */
export function Section({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} role="region">
      <h2 id={id} className="text-lg font-bold text-navy-700 dark:text-white">
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}
