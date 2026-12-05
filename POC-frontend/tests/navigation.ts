import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';

// A controllable stand-in for `next/navigation` (tasks.md T023). Components re-render when the
// URL changes; tests read `nav.url()` / `nav.push` calls to assert navigation. The jsdom
// location follows along so code that reads `window.location` sees the same URL.
let current = new URL('http://localhost:3000/');
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function sync() {
  if (typeof window !== 'undefined') window.history.replaceState(null, '', current.pathname + current.search + current.hash);
}

function go(href: string) {
  current = new URL(href, current);
  sync();
  emit();
}

export const nav = {
  reset(path = '/') {
    current = new URL(path, 'http://localhost:3000');
    sync();
    nav.push.mockClear();
    nav.replace.mockClear();
    nav.refresh.mockClear();
    emit();
  },
  /** Current path + query, e.g. "/projects?status=New". */
  url: () => current.pathname + current.search,
  push: vi.fn((href: string) => go(href)),
  replace: vi.fn((href: string) => go(href)),
  refresh: vi.fn(),
  back: vi.fn(),
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const snapshot = () => current.href;

export const navigationMock = {
  useRouter: () => ({
    push: nav.push,
    replace: nav.replace,
    refresh: nav.refresh,
    back: nav.back,
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => {
    useSyncExternalStore(subscribe, snapshot, snapshot);
    return current.pathname;
  },
  useSearchParams: () => {
    useSyncExternalStore(subscribe, snapshot, snapshot);
    return new URLSearchParams(current.search);
  },
  useParams: () => ({}),
  redirect: vi.fn((href: string) => go(href)),
  notFound: vi.fn(),
};
