"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { ApiError, apiFetch, type ApiErrorBody } from "@/lib/api";
import {
  CATALOG_URL,
  CATEGORIES_URL,
  buildQuery,
  filterChips,
  filtersFromParams,
  isFiltering,
  pageFromParams,
  type CatalogCategory,
  type CatalogFilters,
  type CatalogPage,
} from "@/lib/catalog";
import { CatalogFilterForm } from "./catalog-filters";
import { ActiveFilters, CatalogSkeleton, EmptyCatalog, NoResults, PRODUCT_GRID } from "./catalog-states";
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
  const chips = filterChips(filters, categories);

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

        {!page && !error && <CatalogSkeleton />}

        {page && page.results.length === 0 &&
          (filtering ? <NoResults chips={chips} onChange={(next) => go(next)} onClear={clear} /> : <EmptyCatalog />)}

        {page && page.results.length > 0 && (
          <>
            {filtering && (
              <div className="mb-4">
                <ActiveFilters chips={chips} onChange={(next) => go(next)} />
              </div>
            )}
            <p role="status" className="mb-4 font-mono text-xs text-slate">
              {page.count.toLocaleString("pt-BR")}{" "}
              {filtering
                ? page.count === 1 ? "produto encontrado" : "produtos encontrados"
                : page.count === 1 ? "produto disponível" : "produtos disponíveis"}
            </p>
            <ul aria-label="Produtos" className={PRODUCT_GRID}>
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
