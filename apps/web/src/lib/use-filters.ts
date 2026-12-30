import { useSearchParams } from 'react-router';

/** Filter dan nomor halaman disimpan di URL, jadi tidak hilang saat kembali dari halaman detail. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const change = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key !== 'page') next.delete('page');
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: key !== 'page', preventScrollReset: key !== 'page' },
    );
  return { params, query: params.toString(), get: (key: string) => params.get(key) ?? '', change };
}
