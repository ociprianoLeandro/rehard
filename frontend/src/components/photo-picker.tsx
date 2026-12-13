"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/components/ui";

export type PhotoRules = {
  extensions: readonly string[];
  max_size_bytes: number;
  max_count: number;
};

export type SelectedPhoto = { file: File; preview: string };

function photoSizeLabel(bytes: number) {
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MiB`;
}

export function validatePhotos(photos: File[], rules: PhotoRules) {
  if (!photos.length) return "Selecione pelo menos uma foto.";
  if (photos.length > rules.max_count) return `Envie até ${rules.max_count} fotos.`;

  for (const photo of photos) {
    const name = photo.name.toLowerCase();
    if (!rules.extensions.some((extension) => name.endsWith(extension))) {
      return `O arquivo ${photo.name} tem uma extensão inválida.`;
    }
    if (!photo.size) return `O arquivo ${photo.name} está vazio.`;
    if (photo.size > rules.max_size_bytes) {
      return `O arquivo ${photo.name} excede ${photoSizeLabel(rules.max_size_bytes)}.`;
    }
  }

  return "";
}

export function PhotoPicker({
  id,
  label,
  photos,
  rules,
  error,
  disabled = false,
  onAdd,
  onRemove,
}: {
  id: string;
  label: string;
  photos: SelectedPhoto[];
  rules: PhotoRules;
  error?: string;
  disabled?: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (preview: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const formats = rules.extensions.map((extension) => extension.slice(1).toUpperCase()).join(", ");
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="label">{label}</label>
        <p aria-live="polite" className="text-sm font-medium text-lime-dark">
          {photos.length} de {rules.max_count}
        </p>
      </div>
      <p id={helpId} className="text-sm text-slate">
        De 1 a {rules.max_count} fotos em {formats}, até {photoSizeLabel(rules.max_size_bytes)} por foto.
      </p>
      <div
        className={cn(
          "relative mt-3 rounded-lg border border-dashed border-slate/50 bg-paper transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-lime-dark",
          !disabled && "hover:border-lime-dark hover:bg-lime-soft",
          dragging && "border-lime-dark bg-lime-soft",
          error && "border-red-600",
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? "none" : "copy";
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setDragging(false);
          if (!disabled) onAdd(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          id={id}
          type="file"
          multiple
          accept={rules.extensions.join(",")}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${helpId} ${errorId}` : helpId}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (files.length) onAdd(files);
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span aria-hidden="true" className="pointer-events-none flex min-h-24 flex-col items-center justify-center gap-1 p-3 text-center text-sm">
          <span className="font-semibold text-ink">Selecionar fotos</span>
          <span className="hidden text-slate sm:block">ou arraste e solte os arquivos aqui</span>
        </span>
      </div>
      {photos.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map(({ file, preview }) => (
            <figure key={preview} className="relative min-w-0 overflow-hidden rounded-lg border border-line bg-paper">
              <Image
                src={preview}
                alt=""
                width={240}
                height={160}
                unoptimized
                className="aspect-[3/2] w-full object-cover"
              />
              <figcaption className="truncate border-t border-line px-2 py-1.5 text-xs text-slate" title={file.name}>
                {file.name}
              </figcaption>
              <button
                type="button"
                aria-label={`Remover ${file.name}`}
                disabled={disabled}
                onClick={() => onRemove(preview)}
                className="absolute right-1 top-1 grid size-9 place-items-center rounded-md border border-line bg-white text-xl text-ink hover:bg-paper"
              >
                <span aria-hidden="true">×</span>
              </button>
            </figure>
          ))}
        </div>
      )}
      {error && <p id={errorId} role="alert" className="mt-2 wrap-anywhere text-sm text-red-700">{error}</p>}
    </div>
  );
}
