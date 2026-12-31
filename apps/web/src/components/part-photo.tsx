import type { Photo } from '@pkh/shared';
import { Cog } from 'lucide-react';

export const PartPhoto = ({ photo, name, size = 'small', className = '' }: { photo: Photo; name: string; size?: 'small' | 'large'; className?: string }) => (
  <span className={`relative grid shrink-0 place-items-center overflow-hidden border border-line ${photo ? 'bg-white' : 'bg-zinc-100'} ${className}`}>
    {photo ? (
      <img src={photo[size]} alt={`Foto ${name}`} loading="lazy" decoding="async" className="absolute inset-0 size-full object-contain" />
    ) : (
      <Cog className="size-1/2 text-zinc-400" aria-hidden />
    )}
  </span>
);
