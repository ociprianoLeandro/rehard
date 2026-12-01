"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, PageTitle, StatusPill } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import { errorMessage, formatMoney, remainingLabel, type Order } from "@/lib/orders";

function OrderSummary({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const url = `/api/orders/${encodeURIComponent(id)}/`;

  useEffect(() => {
    let active = true;
    apiFetch<Order>(url)
      .then((data) => active && setOrder(data))
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
    };
  }, [url]);

  const waiting = order?.status === "AWAITING_PAYMENT";
  const expired = waiting && order && new Date(order.expires_at).getTime() <= now;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    // Ao fim do prazo, recarrega: a API marca o pedido como expirado.
    if (!expired) return;
    apiFetch<Order>(url).then(setOrder).catch(() => undefined);
  }, [expired, url]);

  async function cancel() {
    if (!window.confirm("Cancelar o pedido? O item volta ao catálogo e os pontos ficam livres.")) return;
    setBusy(true);
    setError("");
    try {
      setOrder(await apiFetch<Order>(`${url}cancel/`, { method: "POST" }));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!order) {
    return (
      <main className="container-page flex-1 py-12">
        {error ? <p role="alert">{error}</p> : <p role="status">Carregando pedido…</p>}
      </main>
    );
  }

  return (
    <main className="flex-1 bg-paper">
      <section className="bg-ink">
        <div className="container-page py-8 sm:py-10">
          <Link href="/painel/pedidos/" className="font-mono text-xs text-mist underline underline-offset-4 hover:text-bone">← Meus pedidos</Link>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <PageTitle title={`Pedido #${order.id}`} dark />
            <StatusPill status={order.status_label} />
          </div>
        </div>
      </section>

      <div className="container-page grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <section className="card-white p-5 sm:p-7">
          <h2 className="display text-3xl">Resumo</h2>
          <dl className="mt-5 space-y-3">
            <div><dt className="font-mono text-xs text-slate">Item</dt><dd className="wrap-anywhere">{order.item.category_name} · {order.item.description}</dd></div>
            <div><dt className="font-mono text-xs text-slate">Conservação</dt><dd>{order.item.condition_level_label}</dd></div>
            <div className="flex justify-between border-t border-line pt-3"><dt>Preço</dt><dd>{formatMoney(order.item_price)}</dd></div>
            <div className="flex justify-between"><dt>Desconto ({order.points_used.toLocaleString("pt-BR")} pontos)</dt><dd>− {formatMoney(order.discount_amount)}</dd></div>
            <div className="flex justify-between text-lg font-medium"><dt>Total via Pix</dt><dd>{formatMoney(order.total)}</dd></div>
          </dl>
          <p className="mt-4 font-mono text-xs text-slate">Criado em {formatDonationDate(order.created_at, true)}</p>
        </section>

        <aside className="space-y-4">
          <section className="bg-ink p-5 text-bone sm:p-6">
            {waiting && !expired && (
              <>
                <h2 className="font-mono text-xs text-mist">Reserva expira em</h2>
                <p className="mt-2 font-display text-5xl font-bold text-lime" aria-live="polite">{remainingLabel(order.expires_at, now)}</p>
                <p className="mt-3 text-sm text-mist">
                  O pagamento via Pix será liberado na próxima etapa. Os pontos só são debitados após a confirmação do pagamento.
                </p>
                <Button variant="outline-dark" className="mt-4 w-full" disabled={busy} onClick={cancel}>Cancelar pedido</Button>
              </>
            )}
            {waiting && expired && <p role="status">Atualizando reserva…</p>}
            {order.status === "EXPIRED" && <p>A reserva expirou sem pagamento. O item voltou ao catálogo e nenhum ponto foi debitado.</p>}
            {order.status === "CANCELLED" && <p>Pedido cancelado. O item voltou ao catálogo e nenhum ponto foi debitado.</p>}
            {order.status === "PAID" && <p>Pagamento confirmado{order.paid_at && ` em ${formatDonationDate(order.paid_at, true)}`}.</p>}
          </section>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        </aside>
      </div>
    </main>
  );
}

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  return <OrderSummary key={id} id={id} />;
}
