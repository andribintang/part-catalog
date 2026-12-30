import { api } from './api.ts';

export const pushSupported = () => import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const toBase64Url = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const current = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
export const isSubscribed = async () => Notification.permission === 'granted' && (await current()) !== null;

async function register(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  await api.post('/push/subscriptions', { endpoint, keys });
}

/** Mengembalikan false bila pengguna tidak memberi izin. */
export async function subscribe(key: string) {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  // Kunci server pernah diganti: langganan lama tidak bisa dipakai lagi.
  if (old && toBase64Url(old.options.applicationServerKey ?? new ArrayBuffer(0)) !== key) await old.unsubscribe();
  const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await register(subscription);
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
  return true;
}

export async function unsubscribe() {
  const subscription = await current();
  if (!subscription) return;
  await subscription.unsubscribe();
  // Bila gagal, server menghapusnya sendiri saat pengiriman berikutnya ditolak.
  await api.delete('/push/subscriptions', { endpoint: subscription.endpoint }).catch(() => {});
}

/** Browser sesekali mengganti alamat langganan, jadi didaftarkan ulang saat aplikasi dibuka. */
export async function syncPush(key: string) {
  if (pushSupported() && navigator.onLine && (await isSubscribed())) await subscribe(key);
}
