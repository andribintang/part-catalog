import { env } from '../../config/env.ts';

export const pushConfigured = () => env.VAPID_PUBLIC_KEY !== '';
