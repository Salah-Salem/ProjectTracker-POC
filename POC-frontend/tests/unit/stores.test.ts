import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUiStore, UI_STORAGE_KEY } from 'stores/ui-store';
import { createToastStore } from 'stores/toast-store';
import { createSessionStore } from 'stores/session-store';

// data-model.md §9 — Zustand stores (research R14).
describe('ui store', () => {
  it('has the documented defaults', () => {
    const s = createUiStore().getState();
    expect(s.theme).toBe('system');
    expect(s.sidebarCollapsed).toBe(false);
    expect(s.mobileNavOpen).toBe(false);
  });

  it('persists only theme and sidebarCollapsed under pt-ui (version 1)', async () => {
    const store = createUiStore();
    await store.persist.rehydrate();
    store.getState().setTheme('dark');
    store.getState().toggleSidebar();
    store.getState().setMobileNav(true);
    expect(UI_STORAGE_KEY).toBe('pt-ui');
    const saved = JSON.parse(window.localStorage.getItem('pt-ui')!);
    expect(saved.version).toBe(1);
    expect(saved.state).toEqual({ theme: 'dark', sidebarCollapsed: true });
  });

  it('does not overwrite saved preferences with defaults when set() runs before rehydrate', async () => {
    window.localStorage.setItem('pt-ui', JSON.stringify({ state: { theme: 'light', sidebarCollapsed: true }, version: 1 }));
    const store = createUiStore();
    store.getState().setMobileNav(false); // MobileNav's mount effect runs before StoreProvider's rehydrate
    await store.persist.rehydrate();
    expect(store.getState().theme).toBe('light');
    expect(store.getState().sidebarCollapsed).toBe(true);
    expect(JSON.parse(window.localStorage.getItem('pt-ui')!).state.theme).toBe('light');
  });

  it('rehydrates persisted preferences', async () => {
    window.localStorage.setItem('pt-ui', JSON.stringify({ state: { theme: 'light', sidebarCollapsed: true }, version: 1 }));
    const store = createUiStore();
    await store.persist.rehydrate();
    expect(store.getState().theme).toBe('light');
    expect(store.getState().sidebarCollapsed).toBe(true);
  });

  it('setLocale writes the pt_locale cookie, updates <html lang dir> and refreshes', () => {
    const refresh = vi.fn();
    const store = createUiStore();
    store.getState().setLocale('ar', refresh);
    expect(document.cookie).toContain('pt_locale=ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(refresh).toHaveBeenCalledTimes(1);
    store.getState().setLocale('en', refresh);
    expect(document.cookie).toContain('pt_locale=en');
    expect(document.documentElement.dir).toBe('ltr');
  });
});

describe('toast store', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('queues message keys and auto-dismisses non-errors after 5 s', () => {
    const store = createToastStore();
    const id = store.getState().push({ kind: 'success', messageKey: 'common.saved' });
    store.getState().push({ kind: 'error', messageKey: 'errors.unavailable' });
    expect(store.getState().items).toHaveLength(2);
    vi.advanceTimersByTime(5000);
    expect(store.getState().items.map((t) => t.kind)).toEqual(['error']);
    expect(store.getState().items.some((t) => t.id === id)).toBe(false);
  });

  it('dismisses on request', () => {
    const store = createToastStore();
    const id = store.getState().push({ kind: 'error', messageKey: 'errors.conflict', values: { x: 1 } });
    expect(store.getState().items[0].values).toEqual({ x: 1 });
    store.getState().dismiss(id);
    expect(store.getState().items).toEqual([]);
  });
});

describe('session store', () => {
  it('markEnding returns true only once until reset', () => {
    const store = createSessionStore();
    expect(store.getState().status).toBe('active');
    expect(store.getState().markEnding()).toBe(true);
    expect(store.getState().markEnding()).toBe(false);
    expect(store.getState().status).toBe('ending');
    store.getState().reset();
    expect(store.getState().status).toBe('active');
    expect(store.getState().markEnding()).toBe(true);
  });
});
