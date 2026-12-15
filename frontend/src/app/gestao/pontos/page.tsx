"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AdminTitle, FilterTabs, Pager } from "@/components/admin/admin-shell";
import { SearchBox, apiUrl, useListQuery } from "@/components/admin/list-controls";
import { Button, EmptyState, Loading, Notice, Stat } from "@/components/ui";
import { formatDateTime, formatNumber, useAdminData, type Page, type PointMovement } from "@/lib/admin";

type Totals = { days: number; credited: number; used: number; balance: number };

const kinds = [
  { value: "", label: "Todas" },
  { value: "DONATION_CREDIT", label: "Créditos" },
  { value: "PURCHASE_DEBIT", label: "Débitos" },
];

function PointList() {
  const { values, update, goTo, page } = useListQuery(["kind", "search"]);
  const { data, error, reload } = useAdminData<Page<PointMovement> & { totals: Totals }>(
    apiUrl("/api/admin/points/", { ...values, page }),
  );

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle eyebrow="Extrato de todos os usuários" title="Movimentações de pontos" />

      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!data && !error && <Loading className="mt-6">Carregando movimentações…</Loading>}

      {data && (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="Totais">
            <Stat label={`Creditados (${data.totals.days} dias)`} value={`+${formatNumber(data.totals.credited)}`} />
            <Stat label={`Usados em compras (${data.totals.days} dias)`} value={`−${formatNumber(data.totals.used)}`} />
            <Stat label="Saldo somado dos usuários" value={formatNumber(data.totals.balance)} />
          </section>

          <div className="mt-6 flex flex-col gap-4">
            <FilterTabs label="Filtrar por tipo" value={values.kind} onChange={(kind) => update({ kind })} options={kinds} />
            <SearchBox key={values.search} initial={values.search} placeholder="Nome ou e-mail do usuário" onSearch={(search) => update({ search })} />
          </div>

          {data.results.length ? (
            <>
              <div className="mt-6 overflow-x-auto border border-line bg-white">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="font-mono text-xs uppercase tracking-wider text-slate">
                    <tr className="border-b border-line">
                      <th className="p-3">Data</th><th className="p-3">Usuário</th><th className="p-3">Tipo</th>
                      <th className="p-3">Origem</th><th className="p-3 text-right">Pontos</th><th className="p-3 text-right">Saldo após</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.results.map((movement) => {
                      const credit = movement.kind === "DONATION_CREDIT";
                      return (
                        <tr key={movement.id} className="border-t border-line">
                          <td className="p-3 font-mono text-xs">{formatDateTime(movement.created_at)}</td>
                          <td className="p-3">
                            <span className="block font-medium">{movement.user.name}</span>
                            <span className="block font-mono text-xs text-slate">{movement.user.email}</span>
                          </td>
                          <td className="p-3">{movement.kind_label}</td>
                          <td className="p-3 font-mono">
                            {movement.donation && <Link href={`/gestao/doacoes/${movement.donation}/`} className="underline decoration-lime underline-offset-4">Doação #{movement.donation}</Link>}
                            {movement.order && <Link href={`/gestao/pedidos/${movement.order}/`} className="underline decoration-lime underline-offset-4">Pedido #{movement.order}</Link>}
                          </td>
                          <td className={`p-3 text-right font-mono ${credit ? "text-lime-dark" : "text-red-800"}`}>
                            {credit ? "+" : "−"}{formatNumber(movement.points)}
                          </td>
                          <td className="p-3 text-right font-mono">{formatNumber(movement.balance_after)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 font-mono text-xs text-slate">{data.count} movimentações encontradas</p>
              <Pager previous={data.previous} next={data.next} onGo={goTo} />
            </>
          ) : (
            <EmptyState className="mt-6" title="Nenhuma movimentação encontrada.">Mude o filtro ou a busca.</EmptyState>
          )}
        </>
      )}
    </main>
  );
}

export default function GestaoPontosPage() {
  return <Suspense fallback={<Loading className="m-8">Carregando…</Loading>}><PointList /></Suspense>;
}
