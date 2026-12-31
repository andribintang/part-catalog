import { Eye, EyeOff } from 'lucide-react';
import { buttonClass } from './ui/button.tsx';

export const DiscontinuedToggle = ({ hidden, onChange, className = '' }: { hidden: boolean; onChange: (hidden: boolean) => void; className?: string }) => {
  const Icon = hidden ? Eye : EyeOff;
  return (
    <button type="button" onClick={() => onChange(!hidden)} className={`${buttonClass('secondary')} leading-tight ${hidden ? 'border-brand-600! text-brand-700!' : ''} ${className}`}>
      <Icon className="size-4 shrink-0" aria-hidden /> {hidden ? 'Tampilkan discontinue' : 'Sembunyikan discontinue'}
    </button>
  );
};
