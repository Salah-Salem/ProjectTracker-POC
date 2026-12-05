import { notFound } from 'next/navigation';

/** Parses a positive integer route segment or renders the not-found page. */
export function routeId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return id;
}
