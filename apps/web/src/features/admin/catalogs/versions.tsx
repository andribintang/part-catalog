import type { AdminCatalogDetail, CatalogVersion } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { Eye, FileUp, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { TextField } from '../../../components/ui/field.tsx';
import { Badge, Card, FormError } from '../../../components/ui/surface.tsx';
import { api, uploadWithProgress } from '../../../lib/api.ts';
import { formatDateTime, formatNumber, formatSize } from '../../../lib/format.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useRefreshCatalogs } from './queries.ts';

function UploadForm({ catalog, onDone }: { catalog: AdminCatalogDetail; onDone: () => void }) {
  const refresh = useRefreshCatalogs();
  const [percent, setPercent] = useState(0);
  const [tooLarge, setTooLarge] = useState(false);
  const upload = useMutation({
    mutationFn: (body: FormData) => uploadWithProgress(`/admin/catalogs/${catalog.id}/versions`, body, setPercent),
    onSuccess: () => {
      void refresh();
      onDone();
    },
  });
  const fields = fieldsOf(upload.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const file = form.get('file') as File;
        const over = file.size > catalog.uploadMaxMb * 1024 * 1024;
        setTooLarge(over);
        if (over) return;
        // Label harus dikirim sebelum file agar terbaca server.
        const body = new FormData();
        body.set('versionLabel', String(form.get('versionLabel')));
        if (file.size) body.set('file', file);
        setPercent(0);
        upload.mutate(body);
      }}
    >
      <FormError>{formMessage(upload.error)}</FormError>
      <TextField label="Label versi" name="versionLabel" defaultValue={`v${catalog.versions.length + 1}`} error={fields.versionLabel} />
      <TextField label="File PDF" name="file" type="file" accept="application/pdf,.pdf" hint={`Maksimal ${catalog.uploadMaxMb} MB.`} error={tooLarge ? `Ukuran file melebihi ${catalog.uploadMaxMb} MB` : fields.file} />
      {upload.isPending && (
        <div>
          <progress max={100} value={percent} className="h-2 w-full accent-brand-600" aria-label="Kemajuan unggahan" />
          <p className="mt-1 text-sm text-muted">{percent < 100 ? `Mengunggah ${percent}%` : 'Memeriksa file'}</p>
        </div>
      )}
      <Button type="submit" loading={upload.isPending} className="w-full">
        Unggah
      </Button>
    </form>
  );
}

function PartsPageForm({ base, version, onDone }: { base: string; version: CatalogVersion; onDone: () => void }) {
  const refresh = useRefreshCatalogs();
  const save = useMutation({
    mutationFn: (partsFromPage: string) => api.patch(base, { partsFromPage }),
    onSuccess: () => {
      void refresh();
      // Pencocokan berjalan di worker; jumlah part diambil lagi setelah selesai.
      setTimeout(() => void refresh(), 5000);
      onDone();
    },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get('partsFromPage')));
      }}
    >
      <FormError>{formMessage(save.error)}</FormError>
      <TextField
        label="Daftar part dimulai di halaman"
        name="partsFromPage"
        type="number"
        inputMode="numeric"
        min={1}
        max={version.pageCount ?? undefined}
        defaultValue={version.partsFromPage}
        hint="Nomor halaman seperti di pratinjau. Halaman sebelumnya berisi petunjuk pemakaian; contoh nomor di sana sering milik motor lain."
        error={fieldsOf(save.error).partsFromPage}
      />
      <Button type="submit" loading={save.isPending} className="w-full">
        Simpan
      </Button>
    </form>
  );
}

const TEXT = { native: 'Teks bisa dicari', ocr: 'Teks hasil OCR', none: 'Hasil scan, tanpa teks' };

function VersionRow({ catalog, version: v, canEdit }: { catalog: AdminCatalogDetail; version: CatalogVersion; canEdit: boolean }) {
  const refresh = useRefreshCatalogs();
  const [editingPage, setEditingPage] = useState(false);
  const base = `/admin/catalogs/${catalog.id}/versions/${v.id}`;
  const activate = useMutation({ mutationFn: () => api.post(`${base}/activate`), onSuccess: refresh });
  const ocr = useMutation({ mutationFn: () => api.post(`${base}/ocr`), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.delete(base), onSuccess: refresh });
  const ready = v.processStatus === 'ready';
  const live = v.isCurrent && catalog.status === 'published';
  return (
    <li className="space-y-3 px-5 py-4">
      <div>
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {v.versionLabel}
          {v.isCurrent && <Badge tone="success">Dipakai</Badge>}
          {v.processStatus === 'failed' && <Badge tone="warning">Gagal diproses</Badge>}
          {!ready && v.processStatus !== 'failed' && (
            <Badge>
              <LoaderCircle className="mr-1.5 size-3 animate-spin" aria-hidden /> Sedang diproses
            </Badge>
          )}
        </p>
        <p className="mt-1 text-sm break-words text-muted">
          {[v.originalName, v.pageCount && `${formatNumber(v.pageCount)} halaman`, formatSize(v.fileSize), v.textStatus && TEXT[v.textStatus], v.partCount && `${formatNumber(v.partCount)} part dikenali`].filter(Boolean).join(' · ')}
        </p>
        {ready && v.textStatus !== 'none' && (
          <p className="mt-0.5 text-sm text-muted">Part dicocokkan mulai halaman {formatNumber(v.partsFromPage)}</p>
        )}
        {ready && v.textStatus !== 'none' && v.refsTotal !== 0 && (
          <p className="mt-0.5 text-sm text-muted">
            {v.refsTotal === null ? 'Angka di gambar sedang dikenali' : `${formatNumber(v.refsFound!)} dari ${formatNumber(v.refsTotal)} angka di gambar bisa diklik`}
          </p>
        )}
        <p className="mt-0.5 text-sm text-muted">Diunggah {formatDateTime(v.createdAt)}</p>
      </div>
      <FormError>{v.processError ?? (activate.error ?? ocr.error ?? remove.error)?.message}</FormError>
      <div className="flex flex-wrap gap-2">
        {ready && (
          <Link to={`/admin/katalog/${catalog.id}/pratinjau/${v.id}`} className={buttonClass('secondary')}>
            <Eye className="size-4" aria-hidden /> Pratinjau
          </Link>
        )}
        {canEdit && ready && !v.isCurrent && (
          <Button variant="secondary" loading={activate.isPending} onClick={() => activate.mutate()}>
            Pakai versi ini
          </Button>
        )}
        {canEdit && ready && v.textStatus === 'none' && catalog.ocrAvailable && !live && (
          <Button variant="secondary" loading={ocr.isPending} onClick={() => ocr.mutate()}>
            Jalankan OCR
          </Button>
        )}
        {canEdit && ready && v.textStatus !== 'none' && (
          <Button variant="secondary" onClick={() => setEditingPage(true)}>
            Ubah awal daftar part
          </Button>
        )}
        {canEdit && !live && (ready || v.processStatus === 'failed') && (
          <ConfirmButton label="Hapus" confirmLabel="Ya, hapus versi" loading={remove.isPending} onConfirm={() => remove.mutate()} />
        )}
      </div>
      {editingPage && (
        <Dialog title="Awal daftar part" onClose={() => setEditingPage(false)}>
          <PartsPageForm base={base} version={v} onDone={() => setEditingPage(false)} />
        </Dialog>
      )}
    </li>
  );
}

export function VersionSection({ catalog, canEdit }: { catalog: AdminCatalogDetail; canEdit: boolean }) {
  const [uploading, setUploading] = useState(false);
  return (
    <Card>
      <div className="flex items-center justify-between gap-4 p-5">
        <h2 className="text-lg font-bold">File PDF</h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setUploading(true)}>
            <FileUp className="size-4" aria-hidden /> {catalog.versions.length ? 'Unggah versi baru' : 'Unggah PDF'}
          </Button>
        )}
      </div>
      {catalog.versions.length ? (
        <ul className="divide-y divide-line border-t border-line">
          {catalog.versions.map((v) => <VersionRow key={v.id} catalog={catalog} version={v} canEdit={canEdit} />)}
        </ul>
      ) : (
        <p className="border-t border-line px-5 py-8 text-center text-muted">Belum ada PDF.</p>
      )}
      {uploading && (
        <Dialog title="Unggah PDF" onClose={() => setUploading(false)}>
          <UploadForm catalog={catalog} onDone={() => setUploading(false)} />
        </Dialog>
      )}
    </Card>
  );
}
