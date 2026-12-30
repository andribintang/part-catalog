export const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '') || 'item';

/** Menambah akhiran -2, -3, dan seterusnya bila slug sudah dipakai. */
export async function uniqueSlug(text: string, isTaken: (slug: string) => Promise<boolean>) {
  const base = slugify(text);
  let slug = base;
  for (let n = 2; await isTaken(slug); n++) slug = `${base}-${n}`;
  return slug;
}
