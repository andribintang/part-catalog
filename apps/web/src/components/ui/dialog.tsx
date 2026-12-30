import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

/** Memakai <dialog> bawaan browser: fokus terkunci dan tombol Esc sudah ditangani. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-6 text-ink sm:my-auto sm:max-w-md sm:rounded-3xl"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label="Tutup" className="-m-2 grid size-11 place-items-center rounded-full hover:bg-canvas">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  );
}
