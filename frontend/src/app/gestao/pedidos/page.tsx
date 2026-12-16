"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AdminTitle, FilterTabs, Pager } from "@/components/admin/admin-shell";
import { SearchBox, apiUrl, useListQuery } from "@/components/admin/list-controls";
import { Button, EmptyState, Loading, Notice, StatusPill } from "@/components/ui";
import { formatDateTime, formatMoney, useAdminData, type AdminOrder, type Page, type StatusCounts } from "@/lib/admin";

const filters = [
  { value: "", label: "Todos", key: "ALL" },
  { value: "AWAITING_PAYMENT", label: "Aguardando", key: "AWAITING_PAYMENT" },
  { value: "PAID", label: "Pagos", key: "PAID" },
  { value: "EXPIRED", label: "Expirados", key: "EXPIRED" },
  { value: "CANCELLED", label: "Cancelados", key: "CANCELLED" },
  { value: "check", label: "Conferir", key: "CHECK", tone: "warning" as const },
];

function OrderList() {
  const { values, update, goTo, page } = useListQuery(["status", "check", "search"]);
  const selected = values.check === "1" ? "check" : values.status;
  const { data, error, reload } = useAdminData<Page<AdminOrder> & { status_counts: StatusCounts }>(
    apiUrl("/api/admin/orders/", { ...values, page }),
  );

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle eyebrow="Todos os compradores" title="Pedidos e Pix" />
      <p className="mt-3 max-w-2xl text-sm text-slate">
        Somente consulta. O pagamento é confirmado pelo Pix; &ldquo;Conferir&rdquo; reúne Pix pago depois que a reserva caiu e cobranças que não chegaram a ser registradas.
      </p>
      <div className="mt-6 flex flex-col gap-4">
        <FilterTabs
          label="Filtrar pedidos"
          value={selected}
          onChange={(value) => update(value === "check" ? { check: "1", status: "" } : { status: value, check: "" })}
          options={filters.map((option) => ({ ...option, count: data?.status_counts[option.key] }))}
        />
        <SearchBox key={values.search} initial={values.search} placeholder="Comprador, e-mail ou nº do pedido" onSearch={(search) => update({ search })} />
      </div>

      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!data && !error && <Loading className="mt-6">Carregando pedidos…</Loading>}

      {data && (data.results.length ? (
        <>
          <div className="mt-6 overflow-x-auto border border-line bg-white">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="font-mono text-xs uppercase tracking-wider text-slate">
                <tr className="border-b border-line">
                  <th className="p-3">Nº</th><th className="p-3">Comprador</th><th className="p-3">Item</th>
                  <th className="p-3 text-right">Total</th><th className="p-3">Criado</th><th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((order) => (
                  <tr key={order.id} className="border-t border-line hover:bg-lime-soft/50">
                    <td className="p-3 font-mono">
                      <Link href={`/gestao/pedidos/${order.id}/`} className="underline decoration-lime underline-offset-4">#{order.id}</Link>
                    </td>
                    <td className="p-3">
                      <span className="block font-medium">{order.buyer.name}</span>
                      <span className="block font-mono text-xs text-slate">{order.buyer.email}</span>
                    </td>
                    <td className="max-w-xs p-3"><span className="line-clamp-1">{order.item.name}</span></td>
                    <td className="p-3 text-right font-mono">{formatMoney(order.total)}</td>
                    <td className="p-3 font-mono text-xs">{formatDateTime(order.created_at)}</td>
                    <td className="p-3">
                      <span className="flex flex-wrap gap-2">
                        <StatusPill status={order.status_label} />
                        {order.needs_check && <StatusPill status="Conferir" />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-xs text-slate">{data.count} pedidos encontrados</p>
          <Pager previous={data.previous} next={data.next} onGo={goTo} />
        </>
      ) : (
        <EmptyState className="mt-6" title="Nenhum pedido encontrado.">Mude o filtro ou a busca.</EmptyState>
      ))}
    </main>
  );
}

export default function GestaoPedidosPage() {
  return <Suspense fallback={<Loading className="m-8">Carregando…</Loading>}><OrderList /></Suspense>;
}
