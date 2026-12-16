"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AdminTitle, FilterTabs, Pager } from "@/components/admin/admin-shell";
import { SearchBox, apiUrl, useListQuery } from "@/components/admin/list-controls";
import { Button, ButtonLink, EmptyState, Loading, Notice, StatusPill } from "@/components/ui";
import { formatDate, formatMoney, useAdminData, type AdminItem, type Page, type StatusCounts } from "@/lib/admin";

const filters = [
  { value: "", label: "Todos", key: "ALL" },
  { value: "IN_STOCK", label: "Para publicar", key: "IN_STOCK" },
  { value: "IN_REPAIR", label: "Em reparo", key: "IN_REPAIR" },
  { value: "LISTED", label: "No catálogo", key: "LISTED" },
  { value: "RESERVED", label: "Reservados", key: "RESERVED" },
  { value: "SOLD", label: "Vendidos", key: "SOLD" },
  { value: "RECYCLED", label: "Reciclados", key: "RECYCLED" },
];

function ItemList() {
  const { values, update, goTo, page } = useListQuery(["status", "search"]);
  const { data, error, reload } = useAdminData<Page<AdminItem> & { status_counts: StatusCounts }>(
    apiUrl("/api/admin/items/", { ...values, page }),
  );
  const toPublish = values.status === "IN_STOCK";

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle eyebrow="Itens aproveitados das doações" title="Estoque e publicação" />
      <p className="mt-3 max-w-2xl text-sm text-slate">
        Itens em estoque já passaram pela triagem e aguardam preço. Ao publicar, eles entram no catálogo.
      </p>
      <div className="mt-6 flex flex-col gap-4">
        <FilterTabs
          label="Filtrar por situação"
          value={values.status}
          onChange={(status) => update({ status })}
          options={filters.map((option) => ({ ...option, count: data?.status_counts[option.key] }))}
        />
        <SearchBox key={values.search} initial={values.search} placeholder="Nome, categoria ou nº do item" onSearch={(search) => update({ search })} />
      </div>

      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!data && !error && <Loading className="mt-6">Carregando itens…</Loading>}

      {data && (data.results.length ? (
        <>
          <div className="mt-6 overflow-x-auto border border-line bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="font-mono text-xs uppercase tracking-wider text-slate">
                <tr className="border-b border-line">
                  <th className="p-3">Item</th><th className="p-3">Categoria</th><th className="p-3">Nível</th>
                  <th className="p-3 text-right">Sugerido</th><th className="p-3 text-right">Venda</th>
                  <th className="p-3">Situação</th><th className="p-3"><span className="sr-only">Ação</span></th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((item) => (
                  <tr key={item.id} className="border-t border-line hover:bg-lime-soft/50">
                    <td className="max-w-xs p-3">
                      <span className="block font-mono text-xs text-slate">#{item.id} · {formatDate(item.updated_at)}</span>
                      <Link href={`/gestao/estoque/${item.id}/`} className="line-clamp-1 font-medium underline decoration-lime underline-offset-4">{item.name}</Link>
                    </td>
                    <td className="p-3">{item.category_name}</td>
                    <td className="p-3 font-mono">{item.condition_level}</td>
                    <td className="p-3 text-right font-mono">{formatMoney(item.suggested_price)}</td>
                    <td className="p-3 text-right font-mono">{item.sale_price ? formatMoney(item.sale_price) : "—"}</td>
                    <td className="p-3"><StatusPill status={item.status_label} /></td>
                    <td className="p-3 text-right">
                      {item.status === "IN_STOCK" && <ButtonLink href={`/gestao/estoque/${item.id}/`} size="sm">Publicar</ButtonLink>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-xs text-slate">{data.count} itens encontrados</p>
          <Pager previous={data.previous} next={data.next} onGo={goTo} />
        </>
      ) : (
        <EmptyState className="mt-6" title={toPublish ? "Nada para publicar agora." : "Nenhum item encontrado."}>
          {toPublish ? "Quando a equipe técnica concluir uma triagem, os itens aparecem aqui." : "Mude o filtro ou a busca."}
        </EmptyState>
      ))}
    </main>
  );
}

export default function GestaoEstoquePage() {
  return <Suspense fallback={<Loading className="m-8">Carregando…</Loading>}><ItemList /></Suspense>;
}
