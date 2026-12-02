import { formatMoney } from "@/lib/orders";

export const CATALOG_URL = "/api/catalog/items/";
export const CATEGORIES_URL = "/api/catalog/categories/";

export type CatalogItem = {
  id: number;
  name: string;
  category: string;
  category_slug: string;
  price: string;
  condition_level: string;
  condition_level_label: string;
  photo_url: string | null;
};

export type CatalogItemDetail = CatalogItem & {
  description: string;
  report: string;
  photos: string[];
  available: boolean;
  requires_data_wipe: boolean;
  data_wiped: boolean;
};

export type CatalogPage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: CatalogItem[];
};

/** "A: funcionando, pouco uso" → "Funcionando, pouco uso" */
export function conditionDescription(label: string) {
  const separator = label.indexOf(": ");
  const text = separator === -1 ? label : label.slice(separator + 2);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type CatalogCategory = { slug: string; name: string; count: number };

/** Níveis vendáveis; o nível D nunca chega ao catálogo. */
export const CONDITION_OPTIONS = [
  { value: "A", label: "A: funcionando, pouco uso" },
  { value: "B", label: "B: funcionando, com marcas de uso" },
  { value: "C", label: "C: defeito com reparo viável" },
];

/** Os nomes dos parâmetros são os mesmos da URL da página e da API. */
export type CatalogFilters = {
  q: string;
  category: string;
  conditions: string[];
  minPrice: string;
  maxPrice: string;
};

export const EMPTY_FILTERS: CatalogFilters = { q: "", category: "", conditions: [], minPrice: "", maxPrice: "" };

export function filtersFromParams(params: URLSearchParams): CatalogFilters {
  return {
    q: (params.get("q") ?? "").trim(),
    category: params.get("category") ?? "",
    conditions: params.getAll("condition").filter(Boolean),
    minPrice: (params.get("min_price") ?? "").trim(),
    maxPrice: (params.get("max_price") ?? "").trim(),
  };
}

export function pageFromParams(params: URLSearchParams) {
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  return Number.isFinite(page) && page > 1 ? page : 1;
}

/** Monta a query string só com o que foi informado; a página 1 fica implícita. */
export function buildQuery(filters: CatalogFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  filters.conditions.forEach((level) => params.append("condition", level));
  if (filters.minPrice) params.set("min_price", filters.minPrice);
  if (filters.maxPrice) params.set("max_price", filters.maxPrice);
  if (page > 1) params.set("page", String(page));
  return params;
}

/** Quantos grupos de filtro (sem a busca) estão ativos. */
export function activeFilterCount(filters: CatalogFilters) {
  return (
    (filters.category ? 1 : 0) +
    (filters.conditions.length ? 1 : 0) +
    (filters.minPrice || filters.maxPrice ? 1 : 0)
  );
}

export function isFiltering(filters: CatalogFilters) {
  return Boolean(filters.q) || activeFilterCount(filters) > 0;
}

export type FilterChip = { id: string; label: string; without: CatalogFilters };

/** Um chip por filtro ativo; `without` são os filtros depois de remover aquele chip. */
export function filterChips(filters: CatalogFilters, categories: CatalogCategory[]): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.q) chips.push({ id: "q", label: `Busca: “${filters.q}”`, without: { ...filters, q: "" } });
  if (filters.category) {
    const name = categories.find((category) => category.slug === filters.category)?.name ?? filters.category;
    chips.push({ id: "category", label: `Categoria: ${name}`, without: { ...filters, category: "" } });
  }
  for (const level of filters.conditions) {
    chips.push({
      id: `condition-${level}`,
      label: `Conservação: nível ${level}`,
      without: { ...filters, conditions: filters.conditions.filter((other) => other !== level) },
    });
  }
  if (filters.minPrice || filters.maxPrice) {
    const label = filters.minPrice && filters.maxPrice
      ? `${formatMoney(filters.minPrice)} a ${formatMoney(filters.maxPrice)}`
      : filters.minPrice
        ? `a partir de ${formatMoney(filters.minPrice)}`
        : `até ${formatMoney(filters.maxPrice)}`;
    chips.push({ id: "price", label: `Preço: ${label}`, without: { ...filters, minPrice: "", maxPrice: "" } });
  }
  return chips;
}
