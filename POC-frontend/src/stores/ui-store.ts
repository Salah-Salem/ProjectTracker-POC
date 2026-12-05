import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist, type PersistStorage } from 'zustand/middleware';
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

type PersistedUi = Pick<UiState, 'theme' | 'sidebarCollapsed'>;

export const createUiStore = (init: UiState = defaultUiState) => {
  // persist writes on every set(). Any set() before rehydrate() (e.g. MobileNav closing itself on mount,
  // which runs before StoreProvider's effect) would overwrite the saved prefs with the defaults, so
  // writes are ignored until the stored state has been read back.
  let hydrated = false;
  const base = createJSONStorage<PersistedUi>(() => localStorage);
  const storage: PersistStorage<PersistedUi> | undefined = base && {
    getItem: base.getItem,
    removeItem: base.removeItem,
    setItem: (name, value) => (hydrated ? base.setItem(name, value) : undefined),
  };

  return createStore<UiStore>()(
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
        storage,
        partialize: (s): PersistedUi => ({ theme: s.theme, sidebarCollapsed: s.sidebarCollapsed }),
        // Hydrated by StoreProvider after mount, so the server and first client render match.
        skipHydration: true,
        onRehydrateStorage: () => () => {
          hydrated = true;
        },
      },
    ),
  );
};

export type UiStoreApi = ReturnType<typeof createUiStore>;
