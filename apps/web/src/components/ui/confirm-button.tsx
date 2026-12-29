import { useState } from 'react';
import { Button } from './button.tsx';

/** Tindakan yang tidak bisa dibatalkan: ketukan pertama menampilkan konfirmasi. */
export function ConfirmButton({ label, confirmLabel, loading, onConfirm, className }: { label: string; confirmLabel: string; loading: boolean; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      variant={armed ? 'primary' : 'ghost'}
      loading={loading}
      className={className}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
