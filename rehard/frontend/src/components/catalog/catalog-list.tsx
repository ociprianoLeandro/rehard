"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { ApiError, apiFetch, type ApiErrorBody } from "@/lib/api";
import {
  CATALOG_URL,
  CATEGORIES_URL,
  buildQuery,
  filtersFromParams,
  isFiltering,
  pageFromParams,
  type CatalogCategory,
  type CatalogFilters,
  type CatalogPage,
} from "@/lib/catalog";
import { CatalogFilterForm } from "./catalog-filters";
import { ProductCard } from "./product-card";

type Failure = { query: string; message: string };

function flatten(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(flatten);
  if (value && typeof value === "object") return Object.values(value).flatMap(flatten);
  return [];
}

function failureMessage(reason: unknown) {
  if (reason instanceof ApiError) {
    if (reason.status === 404) return "Esta página do catálogo não existe.";
    const messages = reason.status === 400 ? flatten(reason.body as ApiErrorBody | null) : [];
    if (messages.length) return messages.join(" ");
  }
  return "Não foi possível carregar o catálogo.";
}

export function CatalogList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filters = filtersFromParams(searchParams);
  const pageNumber = pageFromParams(searchParams);
  const urlQuery = buildQuery(filters, pageNumber).toString();

  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ query: string; page: CatalogPage } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<CatalogCategory[]>(CATEGORIES_URL)
      .then((list) => {
        if (active) setCategories(list);
      })
      .catch(() => {
        // Sem a lista, o filtro de categoria fica só com "Todas"; o resto segue funcionando.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    apiFetch<CatalogPage>(`${CATALOG_URL}?${urlQuery}`)
      .then((page) => {
        if (active) setResult({ query: urlQuery, page });
      })
      .catch((reason) => {
        if (active) setFailure({ query: urlQuery, message: failureMessage(reason) });
      });

    return () => {
      active = false;
    };
  }, [urlQuery, attempt]);

  const page = result?.query === urlQuery ? result.page : null;
  const error = failure?.query === urlQuery ? failure : null;
  const filtering = isFiltering(filters);

  function go(next: CatalogFilters, target = 1) {
    const query = buildQuery(next, target).toString();
    router.push(query ? `/catalogo/?${query}` : "/catalogo/");
  }

  function goToPage(target: number) {
    go(filters, target);
    window.scrollTo({ top: 0 });
  }

  const clear = () => router.push("/catalogo/");

  return (
    <div className="container-page py-8 sm:py-10" aria-busy={!page && !error}>
      <CatalogFilterForm
        key={urlQuery}
        filters={filters}
        categories={categories}
        onApply={(next) => go(next)}
        onClear={clear}
      />

      <div className="mt-6">
        {error && (
          <div className="card-white p-5 sm:p-6">
            <p role="alert">{error.message}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setFailure(null);
                  setAttempt((current) => current + 1);
                }}
              >
                Tentar novamente
              </Button>
              {(filtering || pageNumber > 1) && <Button variant="outline" onClick={clear}>Ver todo o catálogo</Button>}
            </div>
          </div>
        )}

        {!page && !error && <p role="status" className="text-sm text-slate">Carregando catálogo…</p>}

        {page && page.results.length === 0 && (
          <section className="card-white p-5 sm:p-8">
            <h2 className="display text-3xl">
              {filtering ? "Nenhum produto encontrado" : "Nenhum produto disponível agora"}
            </h2>
            <p className="mt-3 text-slate">
              {filtering
                ? "Tente outras palavras, retire algum filtro ou amplie a faixa de preço."
                : "Novos itens aparecem aqui depois da triagem e da publicação. Volte em breve."}
            </p>
            {filtering && <Button variant="outline" className="mt-4" onClick={clear}>Limpar busca e filtros</Button>}
          </section>
        )}

        {page && page.results.length > 0 && (
          <>
            <p role="status" className="mb-4 font-mono text-xs text-slate">
              {page.count.toLocaleString("pt-BR")}{" "}
              {filtering
                ? page.count === 1 ? "produto encontrado" : "produtos encontrados"
                : page.count === 1 ? "produto disponível" : "produtos disponíveis"}
            </p>
            <ul aria-label="Produtos" className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
              {page.results.map((item) => (
                <li key={item.id} className="min-w-0">
                  <ProductCard item={item} />
                </li>
              ))}
            </ul>
            {(page.previous || page.next) && (
              <nav aria-label="Páginas do catálogo" className="mt-8 flex gap-3">
                <Button variant="outline" disabled={!page.previous} onClick={() => goToPage(pageNumber - 1)}>
                  Anterior
                </Button>
                <Button variant="outline" disabled={!page.next} onClick={() => goToPage(pageNumber + 1)}>
                  Próxima
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
