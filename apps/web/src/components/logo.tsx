import { DEFAULT_APP_NAME } from '@pkh/shared';
import { useBrand } from '../lib/config.ts';

/** `dark` untuk latar gelap. Logo unggahan admin diberi alas putih, karena warnanya tidak diketahui. */
export function Logo({ dark = false }: { dark?: boolean }) {
  const { appName, logo } = useBrand();
  if (logo) return <img src={logo} alt={appName} className={`h-9 max-w-44 object-contain object-left ${dark ? 'rounded-lg bg-white px-2 py-1' : ''}`} />;
  return (
    <span className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="size-9" />
      {appName === DEFAULT_APP_NAME ? (
        <span className="leading-none">
          <span className={`block text-[11px] font-semibold tracking-wider ${dark ? 'text-zinc-300' : 'text-muted'}`}>PART KATALOG</span>
          <span className={`display mt-0.5 block text-2xl tracking-wide ${dark ? 'text-white' : 'text-brand-600'}`}>HONDA</span>
        </span>
      ) : (
        <span className="line-clamp-2 max-w-44 text-left text-sm leading-tight font-bold">{appName}</span>
      )}
    </span>
  );
}
