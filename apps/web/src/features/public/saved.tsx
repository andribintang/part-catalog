import { BookOpen, Bookmark, Cog, Motorbike, X } from 'lucide-react';
import { Link } from 'react-router';
import { Button, buttonClass } from '../../components/ui/button.tsx';
import { Card, EmptyState, PageHeader } from '../../components/ui/surface.tsx';
import { formatSize } from '../../lib/format.ts';
import { type LibraryItem, favorites, recent } from '../../lib/library.ts';
import { offlineCatalogs, removeOffline } from '../../lib/offline.ts';
import { useTitle } from '../../lib/use-title.ts';

const ICONS = { part: Cog, model: Motorbike, catalog: BookOpen };

const Items = ({ items, onRemove }: { items: LibraryItem[]; onRemove: (item: LibraryItem) => void }) => (
  <Card className="overflow-hidden">
    <ul className="divide-y divide-line">
      {items.map((item) => {
        const Icon = ICONS[item.kind] ?? Bookmark;
        return (
          <li key={item.url} className="flex items-center pr-2">
            <Link to={item.url} className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3 hover:bg-canvas md:px-5">
              <Icon className="size-5 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0">
                <span className="block font-medium break-words">{item.title}</span>
                {item.detail && <span className={`block text-sm text-muted ${item.kind === 'part' ? 'font-mono' : ''}`}>{item.detail}</span>}
              </span>
            </Link>
            <button type="button" aria-label={`Hapus ${item.title}`} onClick={() => onRemove(item)} className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
              <X className="size-5" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  </Card>
);

export function SavedPage() {
  useTitle('Tersimpan');
  const saved = favorites.use();
  const seen = recent.use();
  const offline = offlineCatalogs.use();
  return (
    <>
      <PageHeader title="Tersimpan" description="Hanya ada di perangkat ini." />
      <div className={`grid gap-10 ${seen.length ? 'lg:grid-cols-2 lg:items-start lg:gap-8' : ''}`}>
        <div className="min-w-0 space-y-10">
          <section>
            <h2 className="mb-3 flex min-h-11 items-center text-xl font-bold tracking-tight">Disimpan</h2>
            {saved.length ? (
              <Items items={saved} onRemove={favorites.remove} />
            ) : (
              <EmptyState icon={Bookmark} title="Belum ada yang disimpan" action={<Link to="/katalog" className={buttonClass('secondary')}>Jelajahi katalog</Link>}>
                Tekan Simpan pada part, model, atau katalog.
              </EmptyState>
            )}
          </section>
          {offline.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold tracking-tight">
                Tersedia offline <span className="font-normal text-muted">{formatSize(offline.reduce((sum, r) => sum + r.size, 0))}</span>
              </h2>
              <Items
                items={offline.map((r) => ({ kind: 'catalog', url: `/baca/${r.slug}`, title: r.title, detail: `${r.detail}, ${formatSize(r.size)}` }))}
                onRemove={(item) => void removeOffline(offline.find((r) => item.url === `/baca/${r.slug}`)!)}
              />
            </section>
          )}
        </div>
        {seen.length > 0 && (
          <section className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 className="text-xl font-bold tracking-tight">Terakhir dilihat</h2>
              <Button variant="ghost" onClick={recent.clear}>Hapus riwayat</Button>
            </div>
            <Items items={seen} onRemove={recent.remove} />
          </section>
        )}
      </div>
    </>
  );
}
