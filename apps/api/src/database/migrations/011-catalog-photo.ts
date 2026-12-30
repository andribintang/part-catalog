/** Gambar sampul pilihan admin. NULL berarti memakai halaman pertama PDF. */
export const catalogPhoto = {
  name: '011-catalog-photo',
  up: ['ALTER TABLE catalogs ADD COLUMN photo_path VARCHAR(255) NULL AFTER allow_download'],
};
