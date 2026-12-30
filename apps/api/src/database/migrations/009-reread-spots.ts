/** Pengenalan angka diperbaiki untuk gambar beresolusi rendah; worker memeriksa ulang semua katalog saat menyala. Letak lama tetap dipakai sampai selesai. */
export const rereadSpots = {
  name: '009-reread-spots',
  up: ['UPDATE catalog_versions SET refs_total = NULL, refs_found = NULL'],
};
