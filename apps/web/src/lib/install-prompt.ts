import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let promptEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setPrompt(event: BeforeInstallPromptEvent | null) {
  promptEvent = event;
  listeners.forEach((l) => l());
}

// Dipasang saat modul dimuat, karena browser mengirim event ini sangat awal.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  setPrompt(event as BeforeInstallPromptEvent);
});
window.addEventListener('appinstalled', () => setPrompt(null));

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function useInstallPrompt() {
  const event = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => promptEvent,
  );
  return {
    installed: isStandalone(),
    needsIosSteps: isIos() && !isStandalone(),
    install: event
      ? async () => {
          await event.prompt();
          setPrompt(null);
        }
      : null,
  };
}
