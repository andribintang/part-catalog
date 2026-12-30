/** Isian angka: kosong menjadi null, teks yang bukan angka dibiarkan agar ditolak validasi server. */
export function numberOrNull(value: FormDataEntryValue | null): number | string | null {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;
  const number = Number(text);
  return Number.isNaN(number) ? text : number;
}
