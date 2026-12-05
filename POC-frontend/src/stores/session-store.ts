import { createStore } from 'zustand/vanilla';

// data-model.md §9 — makes the session-ended redirect happen exactly once.
export type SessionStatus = 'active' | 'ending' | 'ended';
export type SessionStore = {
  status: SessionStatus;
  /** Returns true only for the first caller after the session ends. */
  markEnding: () => boolean;
  markEnded: () => void;
  reset: () => void;
};

export const createSessionStore = () =>
  createStore<SessionStore>()((set, get) => ({
    status: 'active',
    markEnding: () => {
      if (get().status !== 'active') return false;
      set({ status: 'ending' });
      return true;
    },
    markEnded: () => set({ status: 'ended' }),
    reset: () => set({ status: 'active' }),
  }));

export type SessionStoreApi = ReturnType<typeof createSessionStore>;
