import type { CatalogDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, CloudDownload, Download } from 'lucide-react';
import { useState } from 'react';
import { Button, buttonClass } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { FormError } from '../../components/ui/surface.tsx';
import { formatSize } from '../../lib/format.ts';
import { canSaveOffline, offlineCatalogs, removeOffline, saveOffline } from '../../lib/offline.ts';

/** Dekoder gambar katalog hasil scan baru diunduh saat dibutuhkan, jadi disiapkan bersama katalognya. */
async function prepareDecoders() {
  const { version } = await import('pdfjs-dist');
  await Promise.all(['jbig2', 'openjpeg', 'qcms_bg'].map((name) => fetch(`/pdfjs/${version}/wasm/${name}.wasm`)));
}

export function DownloadDialog({ catalog, onClose }: { catalog: CatalogDetail; onClose: () => void }) {
  const [percent, setPercent] = useState(0);
  const saved = offlineCatalogs.use().find((r) => r.slug === catalog.slug && r.pinned);
  const save = useMutation({
    mutationFn: async () => {
      void navigator.storage?.persist?.();
      await saveOffline(catalog, true, setPercent);
      await prepareDecoders();
    },
  });
  const size = formatSize(catalog.document.fileSize);
  return (
    <Dialog title="Unduh katalog" onClose={onClose}>
      <div className="space-y-3">
        <FormError>{save.error?.message}</FormError>
        {saved && !save.isPending ? (
          <>
            <p role="status" className="flex items-center gap-2 font-medium text-emerald-800"><CircleCheck className="size-5" aria-hidden /> Bisa dibuka tanpa internet</p>
            <Button variant="secondary" className="w-full" onClick={() => void removeOffline(saved)}>Hapus dari perangkat</Button>
          </>
        ) : (
          <>
            <Button className="w-full" loading={save.isPending} disabled={!canSaveOffline()} onClick={() => save.mutate()}>
              {!save.isPending && <CloudDownload className="size-5" aria-hidden />} {save.isPending ? `Menyimpan ${percent}%` : `Simpan offline (${size})`}
            </Button>
            <p className="text-sm text-muted">{canSaveOffline() ? 'Katalog bisa dibuka di aplikasi ini tanpa internet.' : 'Muat ulang aplikasi untuk menyimpan offline.'}</p>
          </>
        )}
        {catalog.document.downloadUrl && (
          <a href={catalog.document.downloadUrl} className={`${buttonClass('secondary')} w-full`}><Download className="size-5" aria-hidden /> Unduh file PDF ({size})</a>
        )}
      </div>
    </Dialog>
  );
}
