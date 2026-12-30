const format = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });
/** Tanggal hari ini menurut WIB, YYYY-MM-DD. Tanggal berlaku harga selalu memakai WIB. */
export const todayWib = () => format.format(new Date());
