const TZ = 'Asia/Jakarta';
const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: TZ });
const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ });
const number = new Intl.NumberFormat('id-ID');

export const formatDate = (v: string) => date.format(new Date(v));
export const formatDateTime = (v: string) => `${dateTime.format(new Date(v))} WIB`;
export const formatNumber = (v: number) => number.format(v);
