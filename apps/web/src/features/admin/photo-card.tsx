import { PHOTO_MAX_MB, type Photo } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ImageUp } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { ConfirmButton } from '../../components/ui/confirm-button.tsx';
import { Card, FormError } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';

/** `path` adalah endpoint yang menerima POST (ganti) dan DELETE (hapus). */
export function PhotoCard({ title, photo, noun = 'foto', path, canEdit, onChanged, children }: { title: string; photo: Photo | string | boolean; noun?: string; path: string; canEdit: boolean; onChanged: () => unknown; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > PHOTO_MAX_MB * 1024 * 1024) throw new Error(`Ukuran gambar maksimal ${PHOTO_MAX_MB} MB`);
      const body = new FormData();
      body.set('photo', file);
      return api.post(path, body);
    },
    onSuccess: onChanged,
  });
  const remove = useMutation({ mutationFn: () => api.delete(path), onSuccess: onChanged });
  return (
    <Card className="p-5">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
      {canEdit && (
        <div className="mt-4 space-y-2">
          <FormError>{(upload.error ?? remove.error)?.message}</FormError>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Pilih ${noun}`}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) upload.mutate(file);
            }}
          />
          <Button variant="secondary" loading={upload.isPending} className="w-full" onClick={() => input.current?.click()}>
            <ImageUp className="size-4" aria-hidden /> {photo ? `Ganti ${noun}` : `Unggah ${noun}`}
          </Button>
          {photo && <ConfirmButton label={`Hapus ${noun}`} confirmLabel={`Ya, hapus ${noun}`} loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />}
          <p className="text-sm text-muted">JPG, PNG, atau WebP. Maksimal {PHOTO_MAX_MB} MB.</p>
        </div>
      )}
    </Card>
  );
}
