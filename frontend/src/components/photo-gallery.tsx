"use client";

import { useRef, useState } from "react";

type GalleryPhoto = { id: number; url: string };

/**
 * Fotos privadas (doação ou item) exibidas na tela, com ampliação e download.
 *
 * As rotas dessas fotos respondem como anexo, então abrir em outra aba baixaria
 * o arquivo; por isso a ampliação acontece num diálogo na própria página.
 */
export function PhotoGallery({
  photos,
  subject,
  empty = "Nenhuma foto.",
  className = "mt-3",
}: {
  photos: GalleryPhoto[];
  /** Completa o texto alternativo: "Foto 1 da doação", "Foto 2 do item #41". */
  subject: string;
  empty?: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);

  if (!photos.length) return <p className={`${className} text-sm text-slate`}>{empty}</p>;

  function show(index: number) {
    setOpen(index);
    dialog.current?.showModal();
  }

  const current = open === null ? null : photos[open];

  return (
    <>
      <ul className={`${className} grid grid-cols-2 gap-3 sm:grid-cols-3`}>
        {photos.map((photo, index) => (
          <li key={photo.id} className="min-w-0">
            <button
              type="button"
              onClick={() => show(index)}
              className="block w-full border border-line bg-paper-2 transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="sr-only">Ampliar: </span>
              {/* Foto privada servida pela API autenticada; o otimizador do Next não tem acesso a ela. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={`Foto ${index + 1} ${subject}`} className="aspect-[4/3] w-full object-cover" loading="lazy" />
            </button>
            <a href={photo.url} download className="mt-1 inline-flex min-h-10 items-center text-xs text-slate underline underline-offset-4 hover:text-ink">
              Baixar foto {index + 1}
            </a>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        onClose={() => setOpen(null)}
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
        aria-label={current ? `Foto ${(open ?? 0) + 1} ${subject}` : undefined}
        className="m-auto max-h-[92vh] w-[min(92vw,64rem)] bg-ink p-0 text-bone backdrop:bg-ink/80"
      >
        {current && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <p className="font-mono text-xs text-mist">Foto {(open ?? 0) + 1} de {photos.length}</p>
              <button type="button" autoFocus onClick={() => dialog.current?.close()} className="min-h-10 px-2 text-sm underline underline-offset-4 hover:text-lime">
                Fechar
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.url} alt={`Foto ${(open ?? 0) + 1} ${subject}`} className="max-h-[80vh] w-full object-contain" />
            {photos.length > 1 && (
              <div className="flex justify-between gap-3 px-4 py-2 text-sm">
                <button type="button" disabled={open === 0} onClick={() => setOpen((i) => (i ?? 0) - 1)} className="min-h-10 px-2 underline underline-offset-4 hover:text-lime disabled:opacity-40 disabled:no-underline">
                  ← Anterior
                </button>
                <button type="button" disabled={open === photos.length - 1} onClick={() => setOpen((i) => (i ?? 0) + 1)} className="min-h-10 px-2 underline underline-offset-4 hover:text-lime disabled:opacity-40 disabled:no-underline">
                  Próxima →
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
