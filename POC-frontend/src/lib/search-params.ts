// Server pages: read one value from Next's searchParams (arrays take the first).
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const one = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? v[0] : v) || null;
