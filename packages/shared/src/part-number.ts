/** Bentuk pencocokan Part Number: huruf besar tanpa spasi dan tanda hubung. */
export const normalizePartNumber = (text: string) => text.toUpperCase().replace(/[\s\-‐-―]/g, '');

const VALID = /^[A-Z0-9]{4,40}$/;
export const isPartNumber = (normalized: string) => VALID.test(normalized);

/**
 * Nama untuk ditampilkan. Di file harga resmi, kolom nama part lama kadang berisi nomor penggantinya,
 * sehingga angka itu tidak boleh tampil seolah-olah nama part.
 */
export function partTitle(part: { name: string; replacements?: { partNumber: string }[] }) {
  const [first] = part.replacements ?? [];
  if (!first || normalizePartNumber(first.partNumber) !== normalizePartNumber(part.name)) return part.name;
  return `Digantikan oleh ${part.replacements!.at(-1)!.partNumber}`;
}
