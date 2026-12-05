import type { HTMLAttributes } from 'react';
import { cx } from 'lib/cx';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('rounded-2xl bg-white p-5 shadow-100 dark:bg-navy-800 dark:shadow-none', className)} {...rest} />;
}
