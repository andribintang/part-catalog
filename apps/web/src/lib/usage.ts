import type { UsageEvent } from '@pkh/shared';
import { api } from './api.ts';

const KEY = 'pkh:counted';
const wibDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });

/**
 * Mengirim catatan pemakaian, paling banyak sekali per hari untuk kegiatan yang sama di
 * perangkat ini. Penandanya hanya ada di perangkat; server tidak menerima ID apa pun.
 */
export function countUsage(event: UsageEvent) {
  if (!navigator.onLine) return;
  const id = event.type === 'visit' ? 'visit' : event.type === 'catalog' ? `catalog:${event.slug}` : `search:${event.q.toLowerCase()}`;
  const day = wibDay.format(new Date());
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day?: unknown; ids?: unknown } | null;
    const ids: unknown[] = saved?.day === day && Array.isArray(saved.ids) ? saved.ids : [];
    if (ids.includes(id)) return;
    localStorage.setItem(KEY, JSON.stringify({ day, ids: [...ids, id].slice(-300) }));
  } catch {
    return; // Tanpa penyimpanan, kunjungan yang sama akan terhitung berulang.
  }
  // Statistik tidak boleh mengganggu pengguna.
  api.post('/events', event).catch(() => {});
}
