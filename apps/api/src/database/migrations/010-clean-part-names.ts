/** Merapikan nama yang terlanjur masuk dengan karakter rusak; impor berikutnya sudah membersihkannya sendiri (cleanName). */
const clean = (table: string, column: string) =>
  `UPDATE ${table} SET ${column} = TRIM(REGEXP_REPLACE(REPLACE(REPLACE(REPLACE(${column}, '┬á', ' '), '┬░', '°'), '├ù', '×'), ' +', ' '))
   WHERE ${column} COLLATE utf8mb4_bin LIKE '%┬á%' OR ${column} COLLATE utf8mb4_bin LIKE '%┬░%' OR ${column} COLLATE utf8mb4_bin LIKE '%├ù%'`;

export const cleanPartNames = {
  name: '010-clean-part-names',
  up: [clean('spare_parts', 'name'), clean('price_list_items', 'name_snapshot')],
};
