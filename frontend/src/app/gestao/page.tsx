"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminTitle } from "@/components/admin/admin-shell";
import { WeeklyChart } from "@/components/admin/weekly-chart";
import { Button, Loading, Notice, StatusPill, cn } from "@/components/ui";
import { formatDateTime, formatMoney, formatNumber, useAdminData, type Metric, type Overview } from "@/lib/admin";

const periods = [7, 30, 90];

function Change({ change }: { change: number | null }) {
  if (change === null) return <span className="text-slate">Sem base no período anterior</span>;
  const up = change > 0;
  const label = change === 0 ? "Estável" : `${up ? "▲" : "▼"} ${Math.abs(change)}%`;
  return (
    <span className={cn(change === 0 ? "text-slate" : up ? "text-lime-dark" : "text-red-800")}>
      {label} <span className="text-slate">vs. período anterior</span>
    </span>
  );
}

function MetricTile({ label, value, metric, hint }: { label: string; value: string; metric?: Metric<number | string>; hint?: string }) {
  return (
    <div className="border border-line bg-white p-5">
      <p className="font-mono text-xs uppercase tracking-wider text-slate">{label}</p>
      <p className="display mt-2 text-4xl sm:text-5xl">{value}</p>
      <p className="mt-2 text-sm">{metric ? <Change change={metric.change} /> : <span className="text-slate">{hint}</span>}</p>
    </div>
  );
}

function PendingCard({ label, text, count, href }: { label: string; text: string; count: number; href?: string }) {
  const content = (
    <>
      <span>
        <span className="block font-mono text-xs uppercase tracking-wider text-lime-dark">{label}</span>
        <span className="mt-1 block text-sm">{text}</span>
      </span>
      <span className="display text-4xl">{formatNumber(count)}</span>
    </>
  );
  const style = cn(
    "flex min-h-20 items-center justify-between gap-4 border p-4",
    count > 0 ? "border-lime-dark bg-lime-soft" : "border-line bg-white",
  );
  return href ? <Link href={href} className={cn(style, "transition-colors hover:border-ink")}>{content}</Link> : <div className={style}>{content}</div>;
}

const pipelineSteps: { key: keyof Overview["pipeline"]; label: string }[] = [
  { key: "awaiting_delivery", label: "Aguardando entrega" },
  { key: "in_triage", label: "Em triagem" },
  { key: "in_repair", label: "Em reparo" },
  { key: "in_stock", label: "Em estoque" },
  { key: "listed", label: "No catálogo" },
  { key: "reserved", label: "Reservados" },
  { key: "sold", label: "Vendidos" },
  { key: "recycled", label: "Reciclados" },
];

export default function GestaoOverviewPage() {
  const [days, setDays] = useState(30);
  const { data, error, reload } = useAdminData<Overview>(`/api/admin/overview/?days=${days}`);
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle
        eyebrow={today.charAt(0).toUpperCase() + today.slice(1)}
        title="Visão geral"
        actions={(
          <label className="flex items-center gap-2 text-sm">
            <span className="font-mono text-xs uppercase tracking-wider text-slate">Período</span>
            <select value={days} onChange={(event) => setDays(Number(event.target.value))} className="min-h-11 border border-line bg-white px-3">
              {periods.map((value) => <option key={value} value={value}>Últimos {value} dias</option>)}
            </select>
          </label>
        )}
      />

      {error && (
        <Notice tone="error" role="alert" className="mt-6">
          {error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button>
        </Notice>
      )}
      {!data && !error && <Loading className="mt-6">Carregando números…</Loading>}

      {data && (
        <>
          <section aria-label="Precisa de você" className="mt-6 grid gap-3 md:grid-cols-3">
            <PendingCard label="Para publicar" text="Itens em estoque aguardando preço" count={data.pending.to_publish} href="/gestao/estoque/?status=IN_STOCK" />
            <PendingCard label="Pix aguardando" text="Reservas de 30 min abertas" count={data.pending.awaiting_payment} href="/gestao/pedidos/?status=AWAITING_PAYMENT" />
            <PendingCard label="Conferir pagamento" text="Pix fora do fluxo normal" count={data.pending.to_check} href="/gestao/pedidos/?check=1" />
          </section>

          <section aria-label={`Números dos últimos ${data.period.days} dias`} className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricTile label="Doações recebidas" value={formatNumber(data.metrics.donations_received.value)} metric={data.metrics.donations_received} />
            <MetricTile label="Itens vendidos" value={formatNumber(data.metrics.items_sold.value)} metric={data.metrics.items_sold} />
            <MetricTile
              label="Vendas pagas"
              value={formatMoney(data.metrics.sales_total.value)}
              hint={`${formatMoney(data.metrics.discount_total.value)} em desconto por pontos`}
            />
            <MetricTile
              label="Pontos creditados"
              value={`+${formatNumber(data.metrics.points_credited.value)}`}
              hint={`${formatNumber(data.metrics.points_used.value)} usados em compras`}
            />
          </section>

          <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section className="card-white min-w-0 p-5">
              <h2 className="display text-2xl">Entradas e saídas por semana</h2>
              <WeeklyChart weeks={data.weekly} />
            </section>

            <section className="card-white min-w-0 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="display text-2xl">Últimos pedidos</h2>
                <Link href="/gestao/pedidos/" className="link-underline text-sm font-medium">Ver todos</Link>
              </div>
              {data.latest_orders.length ? (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {data.latest_orders.map((order) => (
                    <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <Link href={`/gestao/pedidos/${order.id}/`} className="line-clamp-1 font-medium hover:underline">
                          #{order.id} · {order.item.name}
                        </Link>
                        <p className="font-mono text-xs text-slate">{order.buyer.name} · {formatDateTime(order.created_at)} · {formatMoney(order.total)}</p>
                      </div>
                      <StatusPill status={order.status_label} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-slate">Nenhum pedido ainda.</p>
              )}
            </section>
          </div>

          <section className="card-white mt-5 p-5">
            <h2 className="display text-2xl">Onde estão os equipamentos agora</h2>
            <ol className="mt-4 grid grid-cols-2 gap-px border border-ink bg-ink-line sm:grid-cols-4 xl:grid-cols-8">
              {pipelineSteps.map((step) => (
                <li key={step.key} className="bg-ink p-3 text-bone">
                  <span className="block font-mono text-[11px] uppercase tracking-wider text-mist">{step.label}</span>
                  <span className="display mt-1 block text-3xl text-lime">{formatNumber(data.pipeline[step.key])}</span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
