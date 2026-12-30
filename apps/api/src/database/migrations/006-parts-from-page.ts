/** Halaman petunjuk di awal katalog memuat contoh tabel milik motor lain, jadi tidak ikut dicocokkan dengan data part. */
export const partsFromPage = {
  name: '006-parts-from-page',
  up: ['ALTER TABLE catalog_versions ADD COLUMN parts_from_page INT UNSIGNED NOT NULL DEFAULT 1 AFTER page_count'],
};
