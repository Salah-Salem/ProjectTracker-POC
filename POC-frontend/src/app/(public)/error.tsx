'use client';

import { ErrorFallback, type ErrorBoundaryProps } from 'components/errors/ErrorFallback';

/** Catches errors in the public (signed-out) pages. */
export default function PublicError(props: ErrorBoundaryProps) {
  return <ErrorFallback {...props} />;
}
