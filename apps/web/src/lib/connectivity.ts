import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let cachedAt: string | null = null;

/** Waktu data dari cache offline, atau null bila data terakhir datang dari server. */
export function setCachedAt(value: string | null) {
  if (value === cachedAt) return;
  cachedAt = value;
  emit();
}

window.addEventListener('online', emit);
window.addEventListener('offline', emit);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useConnectivity() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  const savedAt = useSyncExternalStore(subscribe, () => cachedAt);
  return { online, savedAt };
}
