let registration: ServiceWorkerRegistration | undefined;
let applying = false;

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Hanya tab yang meminta pembaruan yang dimuat ulang; tab lain tidak terganggu.
    if (applying) window.location.reload();
  });

  void navigator.serviceWorker.register('/sw.js').then((r) => {
    registration = r;
    const check = () => void r.update().catch(() => {});
    setInterval(check, 60 * 60_000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  });
}

/** Dipanggil saat berpindah halaman: momen aman untuk beralih ke versi baru. */
export function applyPendingUpdate() {
  if (!registration?.waiting || applying) return;
  applying = true;
  registration.waiting.postMessage('SKIP_WAITING');
}

/** Setelah rilis, berkas lama bisa sudah hilang dari server. Muat ulang sekali untuk mengambil versi baru. */
export function recoverFromStaleAssets() {
  const KEY = 'stale-reload-at';
  window.addEventListener('vite:preloadError', () => {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (!navigator.onLine || Date.now() - last < 60_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    window.location.reload();
  });
}
