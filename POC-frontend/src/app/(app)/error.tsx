'use client';

import { ErrorFallback, type ErrorBoundaryProps } from 'components/errors/ErrorFallback';

/** Catches errors in signed-in pages; the app shell (nav, bell, user menu) stays usable. */
export default function AppError(props: ErrorBoundaryProps) {
  return <ErrorFallback {...props} />;
}
