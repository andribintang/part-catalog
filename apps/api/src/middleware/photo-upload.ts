import { PHOTO_MAX_MB } from '@pkh/shared';
import multer from 'multer';

/** Satu gambar di isian `photo`; isinya diperiksa dan dikodekan ulang oleh saveImage. */
export const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MAX_MB * 1024 * 1024, files: 1, fields: 0 },
}).single('photo');
