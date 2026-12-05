import { createStore } from 'zustand/vanilla';

// data-model.md §9 — toasts hold message keys, so a language switch re-renders them.
export type ToastKind = 'success' | 'error' | 'info';
export type Toast = {
  id: number;
  kind: ToastKind;
  messageKey: string;
  values?: Record<string, string | number>;
  /** Untranslated service detail shown under the message (e.g. a conflict reason). */
  detail?: string;
  timeoutMs: number | null;
};
export type ToastInput = Omit<Toast, 'id' | 'timeoutMs'> & { timeoutMs?: number | null };
export type ToastStore = {
  items: Toast[];
  push: (toast: ToastInput) => number;
  dismiss: (id: number) => void;
};

export const TOAST_TIMEOUT_MS = 5000;

export const createToastStore = () => {
  let next = 1;
  const store = createStore<ToastStore>()((set, get) => ({
    items: [],
    push: (input) => {
      const id = next++;
      const timeoutMs = input.timeoutMs !== undefined ? input.timeoutMs : input.kind === 'error' ? null : TOAST_TIMEOUT_MS;
      set((s) => ({ items: [...s.items, { ...input, id, timeoutMs }] }));
      if (timeoutMs !== null) setTimeout(() => get().dismiss(id), timeoutMs);
      return id;
    },
    dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
  }));
  return store;
};

export type ToastStoreApi = ReturnType<typeof createToastStore>;
