import type { UsageDay } from '@pkh/shared';
import { useState } from 'react';
import { formatDayMonth, formatNumber } from '../../lib/format.ts';

export type Metric = Exclude<keyof UsageDay, 'day'>;

/** Batas atas sumbu yang bulat: 1, 2, atau 5 kali pangkat sepuluh, dan selalu genap dibagi dua. */
function niceMax(value: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 2)));
  return Math.max(2, [1, 2, 4, 6, 8, 10].map((n) => n * power).find((n) => n >= value)!);
}

/** Grafik batang harian. Nilai tiap hari juga tersedia di tabel di bawahnya. */
export function UsageChart({ daily, metric, label }: { daily: UsageDay[]; metric: Metric; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...daily.map((d) => d[metric])));
  const total = daily.reduce((sum, d) => sum + d[metric], 0);
  const shown = active === null ? undefined : daily[active];
  const move = (step: number) => setActive((i) => Math.min(daily.length - 1, Math.max(0, i === null ? daily.length - 1 : i + step)));
  return (
    <figure>
      <figcaption className="mb-4 flex min-h-6 flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="font-semibold">{label} per hari</span>
        <span aria-live="polite">
          {shown ? (
            <><strong>{formatNumber(shown[metric])}</strong> <span className="text-muted">{formatDayMonth(shown.day)}</span></>
          ) : (
            <span className="text-muted">Total {formatNumber(total)}</span>
          )}
        </span>
      </figcaption>
      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between text-right text-xs text-muted tabular-nums" aria-hidden>
          {[max, max / 2, 0].map((v) => <span key={v} className="-my-2 leading-4">{formatNumber(v)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div
            tabIndex={0}
            role="group"
            aria-label={`Grafik ${label.toLowerCase()} per hari. Gunakan panah kiri dan kanan untuk membaca nilainya.`}
            className="relative flex h-48 rounded-sm"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              move(e.key === 'ArrowLeft' ? -1 : 1);
            }}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
          >
            {[0, 50, 100].map((top) => <span key={top} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ top: `${top}%` }} />)}
            {daily.map((d, i) => (
              <span
                key={d.day}
                data-day={d.day}
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
                className={`relative flex h-full min-w-0 flex-1 items-end justify-center px-px ${i === active ? 'bg-black/5' : ''}`}
              >
                <span
                  className={`w-full max-w-6 rounded-t ${i === active ? 'bg-brand-700' : 'bg-brand-600'}`}
                  // Hari dengan satu kunjungan tetap harus terlihat.
                  style={{ height: d[metric] ? `max(2px, ${(d[metric] / max) * 100}%)` : 0 }}
                />
              </span>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden>
            <span>{formatDayMonth(daily[0]!.day)}</span>
            <span>{formatDayMonth(daily.at(-1)!.day)}</span>
          </div>
        </div>
      </div>
    </figure>
  );
}
