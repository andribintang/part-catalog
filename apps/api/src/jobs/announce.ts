import type { PushMessage } from '@pkh/shared';
import type { Transaction } from 'sequelize';
import { WebPushError, sendNotification } from 'web-push';
import { env, isHttps } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { pushConfigured } from '../modules/push/config.ts';
import { iconUrl } from '../services/branding.ts';
import { execute, select } from '../services/db.ts';
import { loadSettings } from '../services/settings.ts';
import { todayWib } from '../services/wib.ts';

/** Jeda agar beberapa publikasi menjadi satu notifikasi, dan publikasi yang keliru sempat dibatalkan. */
const DELAY_MINUTES = 10;
const PARALLEL = 20;

/** Mengantrekan notifikasi untuk semua yang terbit sejak publishedAt, kecuali sudah ada yang menunggu. */
export async function announce(publishedAt: Date, transaction: Transaction) {
  if (!pushConfigured()) return;
  await execute(
    `INSERT INTO jobs (type, payload_json, run_after)
     SELECT 'push.announce', :payload, NOW(3) + INTERVAL ${DELAY_MINUTES} MINUTE FROM DUAL
     WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE type = 'push.announce' AND status = 'queued')`,
    { payload: JSON.stringify({ since: publishedAt.toISOString() }) },
    transaction,
  );
}

const longDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' });

/** Harga sengaja tidak disebut: notifikasi bisa dibaca lama setelah harganya berubah. */
export async function composeMessage(since: Date): Promise<Omit<PushMessage, 'icon'> | null> {
  const { notifyCatalogs, notifyPrices } = await loadSettings();
  const catalogs = !notifyCatalogs ? [] : await select<{ title: string; slug: string; modelName: string }>(
    `SELECT k.title, k.slug, m.name AS modelName FROM catalogs k
     JOIN motorcycle_models m ON m.id = k.model_id AND m.is_active
     JOIN motorcycle_categories c ON c.id = m.category_id AND c.is_active
     WHERE k.status = 'published' AND k.published_at >= :since ORDER BY k.published_at DESC, k.id DESC`,
    { since },
  );
  const [list] = !notifyPrices ? [] : await select<{ name: string; from: string }>(
    `SELECT name, DATE_FORMAT(effective_from, '%Y-%m-%d') AS \`from\` FROM price_lists
     WHERE status = 'published' AND published_at >= :since ORDER BY effective_from DESC, id DESC LIMIT 1`,
    { since },
  );
  const [first] = catalogs;
  const priceText = list && `${list.name}, ${list.from > todayWib() ? 'mulai berlaku' : 'berlaku sejak'} ${longDate.format(new Date(list.from))}`;
  const catalogText =
    catalogs.length > 1
      ? catalogs.slice(0, 3).map((c) => c.title).join(', ') + (catalogs.length > 3 ? `, dan ${catalogs.length - 3} lainnya` : '')
      : first?.title;
  if (priceText && catalogText) return { title: 'Katalog dan harga diperbarui', body: `${priceText}. Katalog: ${catalogText}`, url: '/' };
  if (priceText) return { title: 'Daftar harga diperbarui', body: priceText, url: '/harga' };
  if (!first) return null;
  return catalogs.length > 1
    ? { title: `${catalogs.length} katalog diperbarui`, body: catalogText!, url: '/' }
    : { title: 'Katalog diperbarui', body: `${first.title} (${first.modelName})`, url: `/baca/${first.slug}` };
}

interface Subscription {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function send(s: Subscription, payload: string) {
  try {
    await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
      vapidDetails: { subject: isHttps ? env.APP_ORIGIN : 'https://localhost', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
      TTL: 24 * 3600,
      timeout: 10_000,
      topic: 'pembaruan',
    });
    return true;
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : null;
    // Izin dicabut atau aplikasi dihapus dari perangkat.
    if (status === 404 || status === 410) await execute('DELETE FROM push_subscriptions WHERE id = :id', { id: s.id });
    // Alamat langganan tidak boleh masuk log karena siapa pun yang memilikinya bisa mengenali perangkat itu.
    else logger.warn({ subscription: s.id, status, reason: status ? undefined : (error as Error).message }, 'Notifikasi gagal terkirim');
    return false;
  }
}

/** Kegagalan per perangkat tidak menggagalkan tugas, supaya yang sudah menerima tidak dikirimi ulang. */
export async function sendAnnouncement({ since }: { since: string }) {
  const message = pushConfigured() && (await composeMessage(new Date(since)));
  if (!message) return;
  const { images } = await loadSettings();
  const payload = JSON.stringify({ ...message, icon: iconUrl(images.icon, 192) } satisfies PushMessage);
  let sent = 0;
  for (let last = 0; ; ) {
    const batch = await select<Subscription>(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE id > :last ORDER BY id LIMIT ${PARALLEL}`,
      { last },
    );
    if (!batch.length) break;
    last = batch.at(-1)!.id;
    sent += (await Promise.all(batch.map((s) => send(s, payload)))).filter(Boolean).length;
  }
  logger.info({ sent }, 'Notifikasi terkirim');
}
