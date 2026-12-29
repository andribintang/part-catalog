/** Bentuk pencocokan Part Number: huruf besar tanpa spasi dan tanda hubung. */
export const normalizePartNumber = (text: string) => text.toUpperCase().replace(/[\s\-‐-―]/g, '');

const VALID = /^[A-Z0-9]{4,40}$/;
export const isPartNumber = (normalized: string) => VALID.test(normalized);
