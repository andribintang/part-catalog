import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  const Icon = state === 'done' ? Check : Copy;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => navigator.clipboard.writeText(text).then(() => setState('done'), () => setState('failed'))}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl text-sm font-medium text-muted hover:bg-canvas hover:text-ink"
    >
      <Icon className={`size-5 ${state === 'done' ? 'text-emerald-700' : ''}`} aria-hidden />
      <span role="status" className={state === 'idle' ? 'sr-only' : 'pr-2'}>
        {state === 'done' ? 'Tersalin' : state === 'failed' ? 'Gagal menyalin' : ''}
      </span>
    </button>
  );
}
