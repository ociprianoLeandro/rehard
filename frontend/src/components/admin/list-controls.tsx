"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";

/** Filtros da lista guardados no endereço, para voltar ao mesmo ponto e compartilhar o link. */
export function useListQuery(keys: string[]) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const values = Object.fromEntries(keys.map((key) => [key, params.get(key) ?? ""]));

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    next.delete("page");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  /** Vai para a página indicada num link `next`/`previous` da API. */
  function goTo(apiLink: string) {
    const page = new URL(apiLink, "http://local").searchParams.get("page");
    const next = new URLSearchParams(params.toString());
    if (page && page !== "1") next.set("page", page); else next.delete("page");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }

  return { values, update, goTo, page: params.get("page") ?? "" };
}

/** Monta a URL da API a partir dos filtros preenchidos. */
export function apiUrl(base: string, values: Record<string, string>) {
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value)).toString();
  return query ? `${base}?${query}` : base;
}

export function SearchBox({ initial, placeholder, onSearch }: { initial: string; placeholder: string; onSearch: (value: string) => void }) {
  const [term, setTerm] = useState(initial);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch(term.trim());
  }

  return (
    <form role="search" onSubmit={submit} className="flex w-full max-w-md gap-2">
      <label className="sr-only" htmlFor="busca-gestao">Buscar</label>
      <input
        id="busca-gestao"
        type="search"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder={placeholder}
        className="min-h-11 min-w-0 flex-1 border border-line bg-white px-3"
      />
      <Button type="submit" variant="dark">Buscar</Button>
    </form>
  );
}
