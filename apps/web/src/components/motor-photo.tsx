import type { Photo } from '@pkh/shared';
import { Bike } from 'lucide-react';

export const MotorPhoto = ({ photo, name, size = 'small', className = '' }: { photo: Photo; name: string; size?: 'small' | 'large'; className?: string }) => (
  <span className={`relative grid place-items-center overflow-hidden ${photo ? 'bg-white' : 'bg-canvas'} ${className}`}>
    {photo ? (
      <img src={photo[size]} alt={`Foto ${name}`} loading={size === 'small' ? 'lazy' : undefined} decoding="async" className="absolute inset-0 size-full object-contain" />
    ) : (
      <Bike className="size-1/3 max-h-16 text-zinc-300" aria-hidden />
    )}
  </span>
);
