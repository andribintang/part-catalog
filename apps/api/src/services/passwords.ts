import { randomInt } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

// Parameter mengikuti rekomendasi OWASP untuk Argon2id (default library ini).
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);

let dummyHash: Promise<string> | undefined;

/** Tetap menghitung hash saat akun tidak ada, agar waktu respons tidak membocorkan keberadaan akun. */
export async function verifyPassword(stored: string | undefined, password: string) {
  if (stored) return verify(stored, password);
  dummyHash ??= hashPassword('akun-tidak-ada');
  await verify(await dummyHash, password);
  return false;
}

// Tanpa karakter yang mudah tertukar (0/O, 1/l/I).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export const temporaryPassword = () =>
  Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
