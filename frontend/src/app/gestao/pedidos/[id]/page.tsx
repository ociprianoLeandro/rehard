"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, Loading, Notice, StatusPill } from "@/components/ui";
import { formatDateTime, formatMoney, formatNumber, useAdminData, type AdminOrderDetail } from "@/lib/admin";

export default function GestaoPedidoPage() {
  const { id } = useParams<{ id: string }>();
  const { data: order, error, reload } = useAdminData<AdminOrderDetail>(`/api/admin/orders/${encodeURIComponent(id)}/`);

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <Link href="/gestao/pedidos/" className="font-mono text-xs text-slate hover:text-ink">← Pedidos e Pix</Link>
      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!order && !error && <Loading className="mt-6">Carregando pedido…</Loading>}

      {order && (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-wider text-slate">Pedido #{order.id} · item #{order.item.id}</p>
              <h1 className="display mt-1 text-4xl sm:text-5xl">{order.item.name}</h1>
            </div>
            <span className="flex flex-wrap gap-2">
              <StatusPill status={order.status_label} />
              {order.needs_check && <StatusPill status="Conferir" />}
            </span>
          </div>

          {order.needs_check && (
            <Notice tone="warning" className="mt-5" title="Este pedido precisa de conferência">
              {order.payments.some((payment) => payment.status === "CONFIRMED")
                ? "O Pix foi confirmado depois que a reserva expirou ou foi cancelada. Verifique no Asaas e combine estorno ou entrega com o comprador."
                : "A criação da cobrança Pix começou, mas nenhuma cobrança foi registrada. Verifique no Asaas se ela existe."}
            </Notice>
          )}

          <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <section className="card-white p-5">
                <h2 className="display text-2xl">Valores</h2>
                <dl className="mt-4 grid gap-3 sm:grid-cols-4">
                  <div><dt className="font-mono text-xs uppercase text-slate">Preço</dt><dd className="mt-1 font-mono">{formatMoney(order.item_price)}</dd></div>
                  <div><dt className="font-mono text-xs uppercase text-slate">Pontos usados</dt><dd className="mt-1 font-mono">{formatNumber(order.points_used)}</dd></div>
                  <div><dt className="font-mono text-xs uppercase text-slate">Desconto</dt><dd className="mt-1 font-mono">− {formatMoney(order.discount_amount)}</dd></div>
                  <div><dt className="font-mono text-xs uppercase text-slate">Total</dt><dd className="display mt-1 text-3xl">{formatMoney(order.total)}</dd></div>
                </dl>
              </section>

              <section className="card-white p-5">
                <h2 className="display text-2xl">Pagamentos Pix</h2>
                {order.payments.length ? (
                  <ul className="mt-4 divide-y divide-line border-t border-line">
                    {order.payments.map((payment) => (
                      <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <span className="min-w-0">
                          <span className="block font-mono wrap-anywhere">{payment.provider} · {payment.external_id}</span>
                          <span className="block font-mono text-xs text-slate">
                            Criado {formatDateTime(payment.created_at)}
                            {payment.confirmed_at && ` · confirmado ${formatDateTime(payment.confirmed_at)}`}
                            {!payment.confirmed_at && payment.expires_at && ` · expira ${formatDateTime(payment.expires_at)}`}
                          </span>
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="font-mono">{formatMoney(payment.amount)}</span>
                          <StatusPill status={payment.status_label} />
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-slate">Nenhuma cobrança registrada.</p>
                )}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="border border-ink bg-ink p-5 text-bone">
                <p className="font-mono text-xs uppercase tracking-wider text-mist">Comprador</p>
                <p className="display mt-2 text-3xl">{order.buyer.name}</p>
                <p className="font-mono text-xs text-mist wrap-anywhere">{order.buyer.email}</p>
              </section>
              <section className="card-white p-5">
                <h2 className="display text-2xl">Linha do tempo</h2>
                <ol className="mt-4 space-y-4 border-l border-line pl-5">
                  {order.timeline.map((event, index) => (
                    <li key={`${event.at}-${index}`} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:bg-lime-dark">
                      <p className="font-medium">{event.label}</p>
                      <p className="font-mono text-xs text-slate">{formatDateTime(event.at)}</p>
                    </li>
                  ))}
                </ol>
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
