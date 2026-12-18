import { useSyncExternalStore } from 'react';

function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const store = createStore({
  status: null,
  view: 'dashboard',
  theme: 'dark',
  toasts: [],
  commandOpen: false,
  locked: true,
});

export function useApp() {
  return useSyncExternalStore(store.subscribe, store.get);
}

export function setView(view) {
  store.set({ view });
}

export function toast(message, tone = 'info') {
  const id = crypto.randomUUID();
  store.set((state) => ({ toasts: [...state.toasts, { id, message, tone }] }));
  setTimeout(() => {
    store.set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  }, 5000);
}

export function toggleTheme() {
  store.set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' }));
}

export async function refreshStatus() {
  const { api } = await import('./api.js');
  try {
    const status = await api.get('/api/status');
    store.set({ status, locked: !status.workspace });
    return status;
  } catch (err) {
    store.set({ status: { appVersion: '?', workspace: null, error: err.message }, locked: true });
    return null;
  }
}

export function errorToast(err) {
  toast(err?.message ?? String(err), 'error');
}
