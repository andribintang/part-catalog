import type { MotorUse } from './years.ts';
import type { Settings } from './schemas.ts';
import type { Permission, RoleCode } from './permissions.ts';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: { code: RoleCode; name: string };
  permissions: Permission[];
  mustChangePassword: boolean;
}

export interface UserRow {
  id: number;
  name: string;
  email: string;
  role: { code: RoleCode; name: string };
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ActivityRow {
  id: number;
  action: string;
  entityType: string | null;
  entityId: number | null;
  userName: string | null;
  createdAt: string;
}

export interface Overview {
  models: number;
  variants: number;
  catalogs: number;
  parts: number;
  prices: number;
  users: number;
}

export interface PublicConfig {
  appName: string;
  /** Null berarti memakai logo bawaan. */
  logo: string | null;
  description: string;
  company: { name: string; address: string; phone: string; email: string };
  /** Null bila aplikasi berjalan normal. Pengelola yang sedang masuk tetap bisa membukanya. */
  maintenance: { message: string; bypass: boolean } | null;
  /** Kunci publik notifikasi, atau null bila belum dikonfigurasi. */
  pushKey: string | null;
  version: string;
  lastCatalogUpdate: string | null;
  lastPriceUpdate: string | null;
}

export interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  modelCount: number;
}

/** URL foto dalam dua ukuran, atau null bila belum ada foto. */
export type Photo = { small: string; large: string } | null;

export interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  modelCount: number;
}

export interface ModelSummary {
  id: number;
  name: string;
  slug: string;
  modelCode: string | null;
  engineCc: number | null;
  yearStart: number | null;
  yearEnd: number | null;
  photo: Photo;
  category: { id: number; name: string; slug: string };
  variantCount: number;
  catalogCount: number;
}

export interface Variant {
  id: number;
  name: string;
  variantCode: string | null;
  yearStart: number | null;
  yearEnd: number | null;
  isActive: boolean;
}

export type AdminModel = ModelSummary & { isActive: boolean };
export type AdminModelDetail = AdminModel & { variants: Variant[] };
export type ModelDetail = ModelSummary & { variants: Variant[]; catalogs: CatalogSummary[] };

export type TextStatus = 'native' | 'ocr' | 'none';

export interface CatalogSummary {
  id: number;
  title: string;
  slug: string;
  periodStart: number | null;
  periodEnd: number | null;
  publishedAt: string | null;
  pageCount: number | null;
  fileSize: number | null;
  /** Gambar unggahan admin, atau halaman pertama PDF bila tidak ada. */
  coverUrl: string | null;
  model: { id: number; name: string; slug: string };
  variants: { id: number; name: string }[];
}

/** Semua yang diperlukan PDF Viewer untuk membuka satu file. */
export interface ViewerDocument {
  title: string;
  fileUrl: string;
  /** Alamat thumbnail; `{page}` diganti nomor halaman. */
  thumbUrl: string;
  /** Alamat API pencarian teks, tanpa prefix /api/v1. */
  searchPath: string;
  /** Alamat API part per halaman, `{page}` diganti nomor halaman. Belum ada di katalog yang disimpan offline oleh versi lama. */
  partsPath?: string;
  /** Alamat API letak angka dan baris yang bisa diklik. */
  spotsPath?: string;
  pageCount: number;
  fileSize: number;
  textStatus: TextStatus;
  downloadUrl: string | null;
}

/** Letak di halaman: x, y, lebar, tinggi, semuanya sebagai bagian dari ukuran halaman (0 sampai 1). */
export type SpotBox = [x: number, y: number, w: number, h: number];
export interface PageSpots {
  /** Kode kelompok gambar, misalnya "F-20-40". Halaman berurutan dengan kode sama memakai satu daftar part. */
  group: string | null;
  /** Angka di gambar. */
  marks: [ref: number, ...box: SpotBox][];
  /** Baris daftar part; `ref` null bila daftarnya tidak memakai angka gambar, misalnya di indeks. */
  rows: [ref: number | null, number: string, ...box: SpotBox][];
}
/** Nomor halaman ke letak angka dan barisnya. */
export type CatalogSpots = Record<string, PageSpots>;

export type CatalogDetail = CatalogSummary & { document: ViewerDocument };

export interface CatalogVersion {
  id: number;
  versionLabel: string;
  originalName: string;
  fileSize: number;
  pageCount: number | null;
  /** Halaman pertama yang dicocokkan dengan data part; sebelumnya berisi petunjuk pemakaian. */
  partsFromPage: number;
  textStatus: TextStatus | null;
  /** Jumlah Part Number terdaftar yang ditemukan di dalam PDF. */
  partCount: number;
  /** Jumlah angka gambar menurut daftar part, dan yang berhasil dikenali. Null selama belum diperiksa. */
  refsTotal: number | null;
  refsFound: number | null;
  processStatus: 'pending' | 'processing' | 'ready' | 'failed';
  processError: string | null;
  isCurrent: boolean;
  createdAt: string;
}

export type AdminCatalog = CatalogSummary & {
  /** Sampul memakai gambar unggahan, bukan halaman pertama PDF. */
  hasPhoto: boolean;
  status: 'draft' | 'published' | 'archived';
  versionLabel: string | null;
  processStatus: CatalogVersion['processStatus'] | null;
  /** Berapa kali dibuka pengunjung sejak awal. */
  views: number;
  createdAt: string;
};
/** Hasil tindakan massal; yang gagal tidak menghentikan yang lain. */
export interface BulkResult {
  done: number;
  failed: { id: number; title: string; message: string }[];
}
export type AdminCatalogDetail = AdminCatalog & {
  allowDownload: boolean;
  versions: CatalogVersion[];
  ocrAvailable: boolean;
  uploadMaxMb: number;
};

export interface PageHit {
  page: number;
  snippet: string;
}

export interface PartCategory {
  id: number;
  name: string;
  slug: string;
  sortOrder: number;
  partCount: number;
}

export interface PartSummary {
  id: number;
  partNumber: string;
  name: string;
  photo: Photo;
  category: { id: number; name: string } | null;
  het: number | null;
  /** Tanggal mulai berlaku, YYYY-MM-DD. */
  effectiveFrom: string | null;
  period: string | null;
  /** Berstatus Discontinue menurut daftar harga yang berlaku. */
  isDiscontinued: boolean;
  /** Nomor pengganti berurutan; yang terakhir adalah nomor terbaru. */
  replacements: PartReplacement[];
}
export interface PartReplacement {
  partNumber: string;
  name: string;
  isDiscontinued: boolean;
}
export type PriceRow = PartSummary;
export type CatalogChoice = MotorUse & { slug: string };
export interface PriceInfo {
  periods: string[];
  effectiveFrom: string | null;
  updatedAt: string | null;
  allowExport: boolean;
  catalogs: CatalogChoice[];
}
export type PartDetail = PartSummary & {
  /** Termasuk motor dan katalog yang masih memakai nomor lamanya. */
  models: { id: number; name: string; slug: string; uses: MotorUse[] }[];
  /** `number` adalah nomor yang tercetak di katalog itu: nomor part ini, atau nomor lama yang digantikannya. */
  catalogPages: { title: string; slug: string; pages: number[]; number: string }[];
  /** Nomor lama yang digantikan part ini. */
  replaces: string[];
};
/** Part untuk gambar di satu halaman katalog. */
export interface PageParts {
  /** Halaman yang diminta, atau halaman daftarnya bila yang diminta hanya berisi gambar. */
  page: number;
  /** Semua halaman yang memuat daftar gambar ini. */
  pages: number[];
  parts: PartSummary[];
}
export type AdminPart = PartSummary & { isActive: boolean };
export type AdminPartDetail = AdminPart & {
  supersededBy: { partNumber: string; name: string } | null;
  compatibilities: { variantId: number; variantName: string; modelId: number; modelName: string }[];
  priceHistory: PriceHistoryRow[];
};
export interface PriceHistoryRow {
  id: number;
  listName: string;
  oldHet: number | null;
  newHet: number | null;
  diffAmount: number | null;
  diffPercent: number | null;
  effectiveFrom: string;
  action: 'publish' | 'unpublish' | 'correction';
  actor: string | null;
  createdAt: string;
}

export interface PriceList {
  id: number;
  name: string;
  period: string;
  effectiveFrom: string;
  scope: 'full' | 'partial';
  status: 'draft' | 'published' | 'unpublished';
  /** Sudah dipublikasikan, tetapi tanggal berlakunya belum tiba. */
  scheduled: boolean;
  publishedAt: string | null;
  itemCount: number;
}
export type ComparisonKind = 'up' | 'down' | 'same' | 'new' | 'missing';
export type PriceListDetail = PriceList & {
  comparison: Record<ComparisonKind | 'large', number>;
  /** Daftar terbit yang tanggal berlakunya lebih baru, sehingga daftar ini tidak menjadi harga terkini. */
  newerList: string | null;
  imports: ImportBatch[];
};
export interface ComparisonRow {
  partId: number;
  partNumber: string;
  name: string;
  oldHet: number | null;
  newHet: number | null;
  diffAmount: number | null;
  diffPercent: number | null;
  kind: ComparisonKind;
}

export interface ImportMapping {
  partNumber: number;
  het: number;
  name: number | null;
  category: number | null;
  status: number | null;
}
export interface ImportSummary {
  valid: number;
  warning: number;
  error: number;
  skipped: number;
  up: number;
  down: number;
  same: number;
  new: number;
  large: number;
  discontinued: number;
}
export interface ImportBatch {
  id: number;
  priceListId: number;
  originalName: string;
  status: 'uploaded' | 'validating' | 'ready' | 'committed' | 'failed';
  error: string | null;
  columns: string[];
  samples: string[][];
  mapping: ImportMapping | null;
  summary: ImportSummary | null;
  createdAt: string;
}
export interface ImportRow {
  rowNo: number;
  partNumber: string;
  name: string;
  rawHet: string;
  het: number | null;
  currentHet: number | null;
  status: 'valid' | 'warning' | 'error' | 'skipped';
  message: string | null;
  /** Baris duplikat berbeda harga; admin memilih salah satu. */
  canChoose: boolean;
}

export type PartHit = PartSummary & Pick<PartDetail, 'models' | 'catalogPages' | 'replaces'>;
export interface SearchResult {
  parts: PartHit[];
  meta: PageMeta;
  models: ModelSummary[];
  catalogs: CatalogSummary[];
  /** Kata pencarian setelah salah ketiknya diperbaiki, bila itu yang dipakai. */
  corrected: string | null;
  /** Istilah yang ikut dicari dengan padanannya di nama part. */
  synonyms: Omit<SearchSynonym, 'id'>[];
}
export interface SearchSynonym {
  id: number;
  term: string;
  matches: string[];
}

export interface UsageDay {
  day: string;
  visits: number;
  catalogs: number;
  searches: number;
}
export interface Analytics {
  /** Satu baris per tanggal WIB, termasuk hari tanpa kegiatan. */
  daily: UsageDay[];
  topCatalogs: { id: number; title: string; modelName: string; total: number }[];
  topSearches: { q: string; total: number }[];
  /** Pencarian yang tidak menemukan apa pun. */
  missedSearches: { q: string; total: number }[];
  /** Null bila notifikasi belum dikonfigurasi di server. */
  subscribers: number | null;
}

/** Isi notifikasi yang dikirim ke service worker. */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  icon: string;
}

export interface AdminSettings extends Settings {
  logo: string | null;
  icon: string | null;
  /** Batas dari konfigurasi server; pengaturan tidak bisa melebihinya. */
  serverUploadMaxMb: number;
  pushConfigured: boolean;
}

export interface BackupFile {
  name: string;
  size: number;
  createdAt: string;
}
export interface BackupStatus {
  files: BackupFile[];
  running: boolean;
  /** Kegagalan terakhir yang belum disusul backup berhasil. */
  error: string | null;
  /** Backup harian aktif tetapi sudah lebih dari dua hari tidak ada yang baru. */
  overdue: boolean;
}
