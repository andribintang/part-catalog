const TZ = 'Asia/Jakarta';
const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: TZ });
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ });
const number = new Intl.NumberFormat('id-ID');

export const formatDate = (v: string) => date.format(new Date(v));
export const formatDateTime = (v: string) => `${dateTime.format(new Date(v))} WIB`;
export const formatYears = (start: number | null, end: number | null) =>
  start === null ? null : end === null ? `${start} sampai sekarang` : start === end ? `${start}` : `${start} sampai ${end}`;
export const formatCc = (cc: number | null) => (cc === null ? null : `${number.format(cc)} cc`);
export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${number.format(Math.round(bytes / 104857.6) / 10)} MB`;
export const formatNumber = (v: number) => number.format(v);
const month = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatRupiah = (v: number) => `Rp ${number.format(v)}`;
/** "2025-01" menjadi "Januari 2025". */
export const formatPeriod = (v: string) => month.format(new Date(`${v}-01`));
export const formatPercent = (v: number) => `${v > 0 ? '+' : ''}${number.format(v)}%`;
export const formatDiff = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}Rp ${number.format(Math.abs(v))}`;
const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
export const formatShortDate = (v: string) => shortDate.format(new Date(v));
const dayMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "2025-01-09" menjadi "9 Jan". */
export const formatDayMonth = (v: string) => dayMonth.format(new Date(v));
