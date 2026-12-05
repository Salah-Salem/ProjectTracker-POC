import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist } from 'zustand/middleware';
import { LOCALE_COOKIE, dirOf, type Locale } from 'i18n/locale';

// data-model.md §9 — client UI preferences only (no server data, no URL state).
export type Theme = 'light' | 'dark' | 'system';
export const UI_STORAGE_KEY = 'pt-ui';
const ONE_YEAR = 60 * 60 * 24 * 365;

export type UiState = {
  theme: Theme;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
};
export type UiActions = {
  setTheme: (theme: Theme) => void;
  toggleSidebar: () => void;
  setMobileNav: (open: boolean) => void;
  /** Writes `pt_locale`, updates `<html lang dir>` and re-renders server components via `refresh`. */
  setLocale: (locale: Locale, refresh: () => void) => void;
};
export type UiStore = UiState & UiActions;

export const defaultUiState: UiState = { theme: 'system', sidebarCollapsed: false, mobileNavOpen: false };

/** Applies the theme class to <html>; `system` follows the OS preference. */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const dark =
    theme === 'dark' ||
    (theme === 'system' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export const createUiStore = (init: UiState = defaultUiState) =>
  createStore<UiStore>()(
    persist(
      (set) => ({
        ...init,
        setTheme: (theme) => {
          set({ theme });
          applyTheme(theme);
        },
        toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
        setMobileNav: (open) => set({ mobileNavOpen: open }),
        setLocale: (locale, refresh) => {
          document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax`;
          document.documentElement.lang = locale;
          document.documentElement.dir = dirOf(locale);
          refresh();
        },
      }),
      {
        name: UI_STORAGE_KEY,
        version: 1,
        storage: createJSONStorage(() => localStorage),
        partialize: (s) => ({ theme: s.theme, sidebarCollapsed: s.sidebarCollapsed }),
        // Hydrated by StoreProvider after mount, so the server and first client render match.
        skipHydration: true,
      },
    ),
  );

export type UiStoreApi = ReturnType<typeof createUiStore>;
