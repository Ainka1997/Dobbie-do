import type { StateStorage } from 'zustand/middleware';

/**
 * Persistence adapter. The store only talks to this interface, so moving to a backend
 * (Supabase, Firebase, …) means writing another StateStorage implementation — e.g. one
 * that reads/writes a `user_data` row — and swapping it in `store/index.ts`.
 */
export const localStorageAdapter: StateStorage = {
  getItem: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage full or blocked — keep working in memory */
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};
