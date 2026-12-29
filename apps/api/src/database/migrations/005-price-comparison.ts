/**
 * Harga pembanding disimpan per baris supaya perbandingan ratusan ribu part tetap cepat.
 * baseline_key menandai dari daftar mana saja nilainya dihitung (lihat prices/comparison.ts).
 */
export const priceComparison = {
  name: '005-price-comparison',
  up: [
    'ALTER TABLE price_list_items ADD COLUMN previous_het INT UNSIGNED NULL AFTER het',
    'ALTER TABLE price_lists ADD COLUMN baseline_key CHAR(64) NULL AFTER published_by',
  ],
};
