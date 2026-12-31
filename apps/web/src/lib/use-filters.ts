import { useSearchParams } from 'react-router';

/** Filter dan nomor halaman disimpan di URL, jadi tidak hilang saat kembali dari halaman detail. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const update = (changes: Record<string, string>) => {
    const paging = 'page' in changes;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!paging) next.delete('page');
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: !paging, preventScrollReset: !paging },
    );
  };
  const change = (key: string, value: string) => update({ [key]: value });
  return { params, query: params.toString(), get: (key: string) => params.get(key) ?? '', change, update };
}
