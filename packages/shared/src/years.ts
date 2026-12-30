/** Rentang tahun; akhir yang kosong berarti sampai sekarang. */
export interface Years {
  yearStart: number | null;
  yearEnd: number | null;
}

/** Sebuah motor yang memakai suatu part, setepat yang diketahui: varian dan tahunnya. */
export interface MotorUse extends Years {
  name: string;
}

export const isYear = (word: string) => /^(19|20)\d\d$/.test(word);

export const coversYear = ({ yearStart, yearEnd }: Years, year: number) => yearStart !== null && yearStart <= year && (yearEnd === null || yearEnd >= year);

/** "PCX 150 (2012–2013)" */
export const motorUseLabel = ({ name, yearStart, yearEnd }: MotorUse) =>
  yearStart === null ? name : `${name} (${yearStart === yearEnd ? yearStart : `${yearStart}–${yearEnd ?? 'sekarang'}`})`;
