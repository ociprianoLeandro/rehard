"use client";

import Link from "next/link";
import { useState } from "react";
import { ButtonLink, cn } from "@/components/ui";
import { conditionDescription, type CatalogItem } from "@/lib/catalog";
import { formatMoney } from "@/lib/orders";
import { ConditionBadge } from "./condition-badge";

export function ProductPhoto({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label="Produto sem foto"
        className={cn("flex aspect-[4/3] w-full items-center justify-center border-b border-line bg-[repeating-linear-gradient(135deg,var(--color-paper-2)_0_12px,var(--color-bone)_12px_13px)] font-mono text-xs text-slate", className)}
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
      className={cn("aspect-[4/3] w-full border-b border-line object-cover", className)}
    />
  );
}

export function ProductCard({ item }: { item: CatalogItem }) {
  return (
    <article className="card-interactive flex h-full min-w-0 flex-col">
      <Link href={`/catalogo/${item.id}/`} tabIndex={-1} aria-hidden="true">
        <ProductPhoto src={item.photo_url} alt="" />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <p className="eyebrow">{item.category}</p>
          <h2 className="mt-1 line-clamp-2 wrap-anywhere text-lg font-medium leading-snug">
            <Link href={`/catalogo/${item.id}/`} className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
              {item.name}
            </Link>
          </h2>
        </div>
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <ConditionBadge level={item.condition_level} />
          <span className="min-w-0 text-slate">{conditionDescription(item.condition_level_label)}</span>
        </p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <p className="display text-3xl" aria-label={`Preço ${formatMoney(item.price)}`}>
            {formatMoney(item.price)}
          </p>
          <ButtonLink href={`/catalogo/${item.id}/`}>Ver detalhes</ButtonLink>
        </div>
      </div>
    </article>
  );
}
