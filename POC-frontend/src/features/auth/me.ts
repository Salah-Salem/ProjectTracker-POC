'use client';

import type { Me } from 'lib/permissions';
import { useMe } from './hooks';

/** The signed-in user as a permissions subject, or null while loading. */
export function useCurrentUser(): Me | null {
  const { data } = useMe();
  return data ? { id: data.id, role: data.role } : null;
}
