export const CATALOG_URL = "/api/catalog/items/";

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
