/** Teks yang diawali karakter ini dijalankan Excel sebagai rumus, jadi diberi awalan kutip. */
const FORMULA = /^[=+\-@\t\r]/;

const cell = (value: string | number | null) => {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Titik koma dan BOM: langsung terbuka per kolom di Excel berbahasa Indonesia. */
export const CSV_BOM = '\uFEFF';
export const csvLine = (values: (string | number | null)[]) => `${values.map(cell).join(';')}\r\n`;
