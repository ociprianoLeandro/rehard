"use client";

import { useState } from "react";
import { ButtonLink, cn } from "@/components/ui";
import { conditionDescription, type CatalogItem } from "@/lib/catalog";
import { formatMoney } from "@/lib/orders";

const conditionStyles: Record<string, string> = {
  A: "border-lime bg-lime-soft text-lime-dark",
  B: "border-sky-300 bg-sky-50 text-sky-900",
  C: "border-amber-300 bg-amber-50 text-amber-900",
};

function ProductPhoto({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label="Produto sem foto"
        className="flex aspect-[4/3] w-full items-center justify-center border-b border-line bg-paper-2 font-mono text-xs text-slate"
      >
        Sem foto
      </div>
    );
  }

  return (
    // Foto servida pela API do reHard; não passa pelo otimizador do Next.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="aspect-[4/3] w-full border-b border-line object-cover"
    />
  );
}

export function ProductCard({ item }: { item: CatalogItem }) {
  return (
    <article className="card-white flex h-full min-w-0 flex-col">
      <ProductPhoto src={item.photo_url} alt={item.name} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <p className="eyebrow">{item.category}</p>
          <h2 className="mt-1 line-clamp-2 wrap-anywhere text-lg font-medium leading-snug">{item.name}</h2>
        </div>
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <span
            className={cn(
              "shrink-0 border px-2 py-1 font-mono text-xs leading-4",
              conditionStyles[item.condition_level] ?? "border-line bg-paper-2 text-ink",
            )}
          >
            Nível {item.condition_level}
          </span>
          <span className="min-w-0 text-slate">{conditionDescription(item.condition_level_label)}</span>
        </p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <p className="display text-3xl" aria-label={`Preço ${formatMoney(item.price)}`}>
            {formatMoney(item.price)}
          </p>
          {/* A tela de detalhes (RH-10, item 2) passa a ser o destino do card. */}
          <ButtonLink href={`/painel/compra/${item.id}/`}>Comprar</ButtonLink>
        </div>
      </div>
    </article>
  );
}
