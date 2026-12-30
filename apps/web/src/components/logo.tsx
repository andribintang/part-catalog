import { DEFAULT_APP_NAME } from '@pkh/shared';
import { useBrand } from '../lib/config.ts';

export function Logo() {
  const { appName, logo } = useBrand();
  if (logo) return <img src={logo} alt={appName} className="h-9 max-w-44 object-contain object-left" />;
  return (
    <span className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="size-9" />
      {appName === DEFAULT_APP_NAME ? (
        <span className="leading-none">
          <span className="block text-[11px] font-semibold tracking-wider text-muted">PART KATALOG</span>
          <span className="mt-1 block text-base font-extrabold tracking-wide text-brand-600">HONDA</span>
        </span>
      ) : (
        <span className="line-clamp-2 max-w-44 text-left text-sm leading-tight font-bold">{appName}</span>
      )}
    </span>
  );
}
