"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { CATALOG_URL, type CatalogPage } from "@/lib/catalog";
import { ProductCard } from "./product-card";

export function CatalogList() {
  const [requestUrl, setRequestUrl] = useState(CATALOG_URL);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState<CatalogPage | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    apiFetch<CatalogPage>(requestUrl)
      .then((result) => {
        if (active) setPage(result);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [requestUrl, attempt]);

  function loadPage(url: string) {
    setPage(null);
    setError(false);
    setRequestUrl(url);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="container-page py-8 sm:py-10" aria-busy={!page && !error}>
      {error && (
        <div className="card-white p-5 sm:p-6">
          <p role="alert">Não foi possível carregar o catálogo.</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setError(false);
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {!page && !error && <p role="status" className="text-sm text-slate">Carregando catálogo…</p>}

      {page && page.results.length === 0 && (
        <section className="card-white p-5 sm:p-8">
          <h2 className="display text-3xl">Nenhum produto disponível agora</h2>
          <p className="mt-3 text-slate">Novos itens aparecem aqui depois da triagem e da publicação. Volte em breve.</p>
        </section>
      )}

      {page && page.results.length > 0 && (
        <>
          <p role="status" className="mb-4 font-mono text-xs text-slate">
            {page.count.toLocaleString("pt-BR")} {page.count === 1 ? "produto disponível" : "produtos disponíveis"}
          </p>
          <ul aria-label="Produtos disponíveis" className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            {page.results.map((item) => (
              <li key={item.id} className="min-w-0">
                <ProductCard item={item} />
              </li>
            ))}
          </ul>
          {(page.previous || page.next) && (
            <nav aria-label="Páginas do catálogo" className="mt-8 flex gap-3">
              <Button variant="outline" disabled={!page.previous} onClick={() => page.previous && loadPage(page.previous)}>
                Anterior
              </Button>
              <Button variant="outline" disabled={!page.next} onClick={() => page.next && loadPage(page.next)}>
                Próxima
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
