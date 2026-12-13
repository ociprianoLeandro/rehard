"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ProductCard } from "./product-card";
import { apiFetch } from "@/lib/api";
import { CATALOG_URL, type CatalogItem, type CatalogPage } from "@/lib/catalog";

export function CatalogPreview() {
  const [items, setItems] = useState<CatalogItem[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<CatalogPage>(CATALOG_URL)
      .then(({ results }) => { if (active) setItems(results.slice(0, 3)); })
      .catch(() => {}); // A navegação para o catálogo continua disponível no hero e no menu.
    return () => { active = false; };
  }, []);

  if (!items.length) return null;

  return (
    <section className="container-page py-9 sm:py-12 lg:py-15" aria-labelledby="available-title">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-1 sm:mb-6">
        <h2 id="available-title" className="display text-3xl sm:text-4xl">Disponíveis no catálogo</h2>
        <Link className="link-underline inline-flex min-h-11 items-center gap-2 text-sm font-bold" href="/catalogo/">
          Ver todos os equipamentos <span aria-hidden="true">→</span>
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3">
        {items.map((item) => <li key={item.id} className="min-w-0"><ProductCard item={item} /></li>)}
      </ul>
    </section>
  );
}
