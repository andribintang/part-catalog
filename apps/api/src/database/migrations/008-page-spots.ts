/**
 * Letak angka di gambar dan baris daftar part, supaya bisa diklik di pembaca katalog. NULL di refs_total berarti belum diperiksa;
 * worker mengerjakan katalog lama saat menyala.
 */
export const pageSpots = {
  name: '008-page-spots',
  up: [
    'ALTER TABLE catalog_pages ADD COLUMN spots JSON NULL',
    'ALTER TABLE catalog_versions ADD COLUMN refs_total INT UNSIGNED NULL AFTER parts_from_page, ADD COLUMN refs_found INT UNSIGNED NULL AFTER refs_total',
  ],
};
