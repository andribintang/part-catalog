import { Download } from 'lucide-react';
import { Button } from '../../components/ui/button.tsx';
import { Card } from '../../components/ui/surface.tsx';
import { useInstallPrompt } from '../../lib/install-prompt.ts';

/** Hanya tampil bila perangkat memang bisa memasang aplikasi. */
export function InstallCard() {
  const { installed, install, needsIosSteps } = useInstallPrompt();
  if (installed || (!install && !needsIosSteps)) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <h2 className="font-semibold">Pasang di perangkat Anda</h2>
        <p className="mt-1 text-sm text-muted">
          {install
            ? 'Buka langsung dari layar utama, seperti aplikasi biasa.'
            : 'Di Safari, ketuk tombol Bagikan lalu pilih "Tambah ke Layar Utama".'}
        </p>
      </div>
      {install && (
        <Button variant="secondary" onClick={() => void install()}>
          <Download className="size-4" aria-hidden /> Pasang
        </Button>
      )}
    </Card>
  );
}
