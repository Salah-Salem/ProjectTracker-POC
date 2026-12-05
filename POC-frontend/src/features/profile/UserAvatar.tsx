'use client';

import type { User } from 'lib/api/types';
import { cx } from 'lib/cx';
import { usePhoto } from './hooks';

const SIZES = { sm: 'h-8 w-8 text-xs', lg: 'h-24 w-24 text-2xl' } as const;

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** The user's photo, or their initials while it loads or when there is none. Decorative by default. */
export function UserAvatar({ user, size = 'sm', alt = '' }: { user: Pick<User, 'id' | 'hasPhoto' | 'displayName'>; size?: keyof typeof SIZES; alt?: string }) {
  const photo = usePhoto(user);
  const box = cx('flex shrink-0 items-center justify-center overflow-hidden rounded-full', SIZES[size]);
  if (user.hasPhoto && photo.data) {
    // A data URL from the BFF; next/image adds nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo.data} alt={alt} aria-hidden={alt ? undefined : true} className={cx(box, 'object-cover')} />;
  }
  return (
    <span aria-hidden="true" className={cx(box, 'bg-brand-500 font-bold text-white')}>
      {initials(user.displayName)}
    </span>
  );
}
