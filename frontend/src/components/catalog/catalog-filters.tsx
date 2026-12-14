"use client";

import { useState, type FormEvent } from "react";
import { Button, Notice } from "@/components/ui";
import {
  CONDITION_OPTIONS,
  activeFilterCount,
  isFiltering,
  type CatalogCategory,
  type CatalogFilters,
} from "@/lib/catalog";

type Props = {
  filters: CatalogFilters;
  categories: CatalogCategory[];
  onApply: (filters: CatalogFilters) => void;
  onClear: () => void;
};

function text(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

/**
 * Formulário não controlado: os campos nascem da URL. O pai o remonta (`key`)
 * quando a URL muda, por exemplo ao voltar no navegador.
 */
export function CatalogFilterForm({ filters, categories, onApply, onClear }: Props) {
  const [error, setError] = useState("");
  const activeCount = activeFilterCount(filters);
  const knownCategory = !filters.category || categories.some((category) => category.slug === filters.category);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next: CatalogFilters = {
      q: text(data, "q"),
      category: text(data, "category"),
      conditions: data.getAll("condition").map(String),
      minPrice: text(data, "min_price"),
      maxPrice: text(data, "max_price"),
    };
    if (next.minPrice && next.maxPrice && Number(next.minPrice) > Number(next.maxPrice)) {
      setError("O preço mínimo não pode ser maior que o máximo.");
      return;
    }
    setError("");
    onApply(next);
  }

  return (
    <form role="search" aria-label="Buscar e filtrar produtos" onSubmit={submit} className="card-white p-4 sm:p-5">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor="catalog-q" className="sr-only">Buscar produtos</label>
          <input
            id="catalog-q"
            name="q"
            type="search"
            maxLength={100}
            defaultValue={filters.q}
            placeholder="Buscar por nome ou categoria"
            className="input"
          />
        </div>
        <Button type="submit" size="lg" className="shrink-0">Buscar</Button>
      </div>

      <details open={activeCount > 0} className="mt-4 border-t border-line pt-4">
        <summary className="min-h-11 cursor-pointer py-2 font-mono text-sm font-medium">
          Filtros{activeCount > 0 && ` (${activeCount})`}
        </summary>

        <div className="mt-3 grid gap-5 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr]">
          <div>
            <label htmlFor="catalog-category" className="label">Categoria</label>
            <select id="catalog-category" name="category" defaultValue={filters.category} className="input">
              <option value="">Todas as categorias</option>
              {!knownCategory && <option value={filters.category}>{filters.category}</option>}
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name} ({category.count})
                </option>
              ))}
            </select>
          </div>

          <fieldset className="min-w-0">
            <legend className="label">Conservação</legend>
            <div className="space-y-1">
              {CONDITION_OPTIONS.map((option) => (
                <label key={option.value} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="condition"
                    value={option.value}
                    defaultChecked={filters.conditions.includes(option.value)}
                    className="size-5 shrink-0 accent-lime-dark"
                  />
                  <span className="min-w-0">{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="min-w-0 sm:col-span-2 lg:col-span-1">
            <legend className="label">Preço (R$)</legend>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="catalog-min-price" className="mb-1 block text-xs text-slate">Mínimo</label>
                <input
                  id="catalog-min-price"
                  name="min_price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  defaultValue={filters.minPrice}
                  placeholder="0"
                  className="input"
                />
              </div>
              <div className="min-w-0 flex-1">
                <label htmlFor="catalog-max-price" className="mb-1 block text-xs text-slate">Máximo</label>
                <input
                  id="catalog-max-price"
                  name="max_price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  defaultValue={filters.maxPrice}
                  className="input"
                />
              </div>
            </div>
          </fieldset>
        </div>

        {error && <Notice tone="error" role="alert" className="mt-4">{error}</Notice>}

        <div className="mt-5 flex flex-wrap gap-3">
          <Button type="submit" variant="dark">Aplicar filtros</Button>
          {isFiltering(filters) && (
            <Button variant="outline" onClick={onClear}>Limpar tudo</Button>
          )}
        </div>
      </details>
    </form>
  );
}
