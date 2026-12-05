'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { applyTheme, createUiStore, type UiStore, type UiStoreApi } from './ui-store';
import { createToastStore, type ToastStore, type ToastStoreApi } from './toast-store';
import { createSessionStore, type SessionStore, type SessionStoreApi } from './session-store';

// One set of stores per request / browser tab, following the Zustand Next.js guide (research R14).
type Stores = { ui: UiStoreApi; toast: ToastStoreApi; session: SessionStoreApi };
const StoreContext = createContext<Stores | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [stores] = useState<Stores>(() => ({ ui: createUiStore(), toast: createToastStore(), session: createSessionStore() }));

  useEffect(() => {
    void Promise.resolve(stores.ui.persist.rehydrate()).then(() => applyTheme(stores.ui.getState().theme));
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(stores.ui.getState().theme);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, [stores]);

  return <StoreContext.Provider value={stores}>{children}</StoreContext.Provider>;
}

function useStores(): Stores {
  const stores = useContext(StoreContext);
  if (!stores) throw new Error('Store hooks must be used inside <StoreProvider>.');
  return stores;
}

export const useUiStore = <T,>(selector: (s: UiStore) => T): T => useStore(useStores().ui, selector);
export const useToastStore = <T,>(selector: (s: ToastStore) => T): T => useStore(useStores().toast, selector);
export const useSessionStore = <T,>(selector: (s: SessionStore) => T): T => useStore(useStores().session, selector);

/** Non-reactive access, for event handlers and cache callbacks. */
export const useStoreApis = useStores;
