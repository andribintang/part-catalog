import { type CatalogSummary, motorUseLabel, normalizePartNumber, partTitle, slugParamSchema } from '@pkh/shared';
import { AppError } from '../../middleware/errors.ts';
import { getPublicCatalog, listPublicCatalogs } from '../catalogs/queries.ts';
import { getPublicModel, listPublicCategories, listPublicModels } from '../motorcycles/queries.ts';
import { getPublicPart } from '../parts/queries.ts';

export interface Link {
  name: string;
  path: string;
}
export interface PageInfo {
  status: number;
  /** Sama dengan judul yang dipasang aplikasi lewat useTitle. */
  title: string | null;
  /** Null berarti deskripsi aplikasi dari pengaturan. */
  description: string | null;
  /** Alamat utama halaman ini. Null berarti tidak untuk mesin pencari. */
  canonical: string | null;
  image?: string | null;
  breadcrumbs?: Link[];
  /** Tautan yang bisa diikuti mesin pencari tanpa JavaScript. */
  links?: Link[];
}

const hidden = (title: string | null, status = 200): PageInfo => ({ status, title, description: null, canonical: null });
export const plainPage = (status: number) => hidden(null, status);

const catalogLink = (c: CatalogSummary): Link => ({ name: c.title, path: `/baca/${c.slug}` });
const HOME: Link = { name: 'Beranda', path: '/' };
const CATALOGS: Link = { name: 'Katalog', path: '/katalog' };
const slugOf = (slug: string | undefined) => slugParamSchema.parse({ slug }).slug;

type Resolver = (param: string, query: URLSearchParams) => PageInfo | Promise<PageInfo>;

const PAGES: Record<string, Resolver> = {
  '': async () => {
    const [categories, catalogs] = await Promise.all([listPublicCategories(), listPublicCatalogs({ page: 1, limit: 20 })]);
    return {
      status: 200,
      title: null,
      description: null,
      canonical: '/',
      links: [CATALOGS, { name: 'Daftar harga', path: '/harga' }, ...categories.map((c) => ({ name: c.name, path: `/katalog/${c.slug}` })), ...catalogs.data.map(catalogLink)],
    };
  },
  katalog: async () => ({
    status: 200,
    title: 'Katalog',
    description: 'Pilih jenis dan model motor Honda untuk membuka katalog spare part-nya.',
    canonical: '/katalog',
    breadcrumbs: [HOME, CATALOGS],
    links: (await listPublicCategories()).map((c) => ({ name: c.name, path: `/katalog/${c.slug}` })),
  }),
  'katalog/:': async (param) => {
    const slug = slugOf(param);
    const category = (await listPublicCategories()).find((c) => c.slug === slug);
    if (!category) return hidden('Halaman tidak ditemukan', 404);
    const models = await listPublicModels({ q: '', category: slug, sort: 'name', page: 1, limit: 100 });
    const path = `/katalog/${slug}`;
    return {
      status: 200,
      title: category.name,
      description: `Katalog spare part motor Honda ${category.name}. Pilih model untuk melihat Part Number dan harga HET.`,
      canonical: path,
      breadcrumbs: [HOME, CATALOGS, { name: category.name, path }],
      links: models.data.map((m) => ({ name: m.name, path: `/motor/${m.slug}` })),
    };
  },
  'motor/:': async (param) => {
    const m = await getPublicModel(slugOf(param));
    const path = `/motor/${m.slug}`;
    return {
      status: 200,
      title: m.name,
      description: `Katalog spare part ${m.name}: gambar komponen, Part Number, dan harga HET.`,
      canonical: path,
      image: m.photo && m.photo.large.replace('/media/', '/og/foto/').replace(/-\d+\.webp$/, '.jpg'),
      breadcrumbs: [HOME, CATALOGS, { name: m.category.name, path: `/katalog/${m.category.slug}` }, { name: m.name, path }],
      links: m.catalogs.map(catalogLink),
    };
  },
  'baca/:': async (param, query) => {
    const c = await getPublicCatalog(slugOf(param));
    const asked = Number(query.get('hal'));
    const page = Number.isInteger(asked) && asked > 1 && asked <= c.document.pageCount ? asked : 1;
    const path = `/baca/${c.slug}`;
    return {
      status: 200,
      title: page > 1 ? `${c.title}, halaman ${page}` : c.title,
      description: `Katalog spare part ${c.model.name}, ${c.document.pageCount} halaman. Bisa dibaca, dicari, dan dibagikan langsung.`,
      canonical: path,
      image: c.document.fileUrl.replace(/^.*\/([^/]+)\.pdf$/, `/og/katalog/$1/${page}.jpg`),
      breadcrumbs: [HOME, CATALOGS, { name: c.model.name, path: `/motor/${c.model.slug}` }, { name: c.title, path }],
    };
  },
  'part/:': async (param) => {
    const p = await getPublicPart(normalizePartNumber(param));
    const path = `/part/${normalizePartNumber(p.partNumber)}`;
    // Nama yang berisi nomor pengganti bukan nama part.
    const name = partTitle(p) === p.name ? `${p.name}, ` : '';
    const models = p.models.flatMap((m) => m.uses.map(motorUseLabel)).slice(0, 4).join(', ');
    return {
      status: 200,
      title: `${p.partNumber} ${partTitle(p)}`,
      // Tanpa angka harga: WhatsApp dan mesin pencari menyimpan teks ini, jadi harga lama bisa terus beredar.
      description: `Harga HET terbaru ${name}Part Number ${p.partNumber}${models && `, untuk ${models}`}.`,
      canonical: path,
      image: p.photo && p.photo.large.replace('/media/', '/og/foto/').replace(/-\d+\.webp$/, '.jpg'),
      breadcrumbs: [HOME, { name: 'Daftar harga', path: '/harga' }, { name: p.partNumber, path }],
      links: [...p.models.map((m) => ({ name: m.name, path: `/motor/${m.slug}` })), ...p.catalogPages.map((c) => ({ name: c.title, path: `/baca/${c.slug}` }))],
    };
  },
  harga: () => ({
    status: 200,
    title: 'Daftar harga',
    description: 'Daftar Harga Eceran Tertinggi (HET) spare part motor Honda. Cari dengan Part Number atau nama part.',
    canonical: '/harga',
    breadcrumbs: [HOME, { name: 'Daftar harga', path: '/harga' }],
  }),
  tentang: () => ({ status: 200, title: 'Tentang', description: null, canonical: '/tentang' }),
  cari: () => hidden('Cari'),
  tersimpan: () => hidden('Tersimpan'),
};

/** Status dan keterangan halaman publik untuk satu alamat. */
export async function describePage(path: string, query: URLSearchParams): Promise<PageInfo> {
  const [first = '', second, ...rest] = path.split('/').filter(Boolean);
  if (first === 'admin') return hidden('Dashboard');
  const resolve = rest.length ? undefined : Object.hasOwn(PAGES, second ? `${first}/:` : first) && PAGES[second ? `${first}/:` : first];
  if (!resolve) return hidden('Halaman tidak ditemukan', 404);
  try {
    return await resolve(second ?? '', query);
  } catch (error) {
    if ((error instanceof AppError && error.status === 404) || (error as Error).name === 'ZodError') return hidden('Halaman tidak ditemukan', 404);
    throw error;
  }
}
