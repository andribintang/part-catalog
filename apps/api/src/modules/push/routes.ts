import { createHash } from 'node:crypto';
import { pushEndpointSchema, pushSubscriptionSchema } from '@pkh/shared';
import { type RequestHandler, Router } from 'express';
import { AppError } from '../../middleware/errors.ts';
import { execute } from '../../services/db.ts';
import { pushConfigured } from './config.ts';

const hashOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');

export const pushRoutes = (limit: RequestHandler) =>
  Router()
    .post('/push/subscriptions', limit, async (req, res) => {
      if (!pushConfigured()) throw new AppError(409, 'PUSH_DISABLED', 'Notifikasi belum diaktifkan di server');
      const { endpoint, keys } = pushSubscriptionSchema.parse(req.body);
      await execute(
        `INSERT INTO push_subscriptions (endpoint_hash, endpoint, p256dh, auth) VALUES (:hash, :endpoint, :p256dh, :auth)
         ON DUPLICATE KEY UPDATE p256dh = :p256dh, auth = :auth`,
        { hash: hashOf(endpoint), endpoint, ...keys },
      );
      res.status(204).end();
    })
    // Alamat langganan bersifat rahasia dan hanya diketahui perangkatnya, jadi cukup sebagai bukti kepemilikan.
    .delete('/push/subscriptions', limit, async (req, res) => {
      const { endpoint } = pushEndpointSchema.parse(req.body);
      await execute('DELETE FROM push_subscriptions WHERE endpoint_hash = :hash', { hash: hashOf(endpoint) });
      res.status(204).end();
    });
