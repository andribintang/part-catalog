/** Kata-kata dalam teks pencarian: huruf kecil, tanpa tanda baca. */
export const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
