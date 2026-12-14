"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, Loading, Notice, PageTitle, StatusPill } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import { errorMessage, formatMoney, type OrderList } from "@/lib/orders";

const LIST_URL = "/api/orders/";

export default function OrdersPage() {
  const [requestUrl, setRequestUrl] = useState(LIST_URL);
  const [page, setPage] = useState<OrderList | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<OrderList>(requestUrl)
      .then((data) => active && setPage(data))
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
    };
  }, [requestUrl]);

  function load(url: string) {
    setPage(null);
    setError("");
    setRequestUrl(url);
  }

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page py-8 sm:py-12">
          <PageTitle title="Meus pedidos" dark />
        </div>
      </section>
      <div className="container-page py-8">
        {error && <Notice tone="error" role="alert">{error}</Notice>}
        {!page && !error && <Loading>Carregando pedidos…</Loading>}
        {page && (page.results.length ? (
          <ul className="divide-y divide-line border border-line bg-white">
            {page.results.map((order) => (
              <li key={order.id}>
                <Link href={`/painel/pedidos/${order.id}/`} className="grid gap-2 p-4 hover:bg-paper-2 md:grid-cols-[5rem_minmax(0,1fr)_8rem_11rem] md:items-center">
                  <span className="font-mono text-sm">#{order.id}</span>
                  <span className="min-w-0">
                    <span className="line-clamp-1 wrap-anywhere font-medium">{order.item.category_name} · {order.item.description}</span>
                    <span className="mt-1 block font-mono text-xs text-slate">{formatDonationDate(order.created_at, true)}</span>
                  </span>
                  <span className="font-medium">{formatMoney(order.total)}</span>
                  <StatusPill status={order.status_label} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate">Você ainda não fez pedidos.</p>
        ))}
        {page && (page.previous || page.next) && (
          <div className="mt-5 flex gap-3">
            <Button variant="outline" size="sm" disabled={!page.previous} onClick={() => page.previous && load(page.previous)}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={!page.next} onClick={() => page.next && load(page.next)}>Próxima</Button>
          </div>
        )}
      </div>
    </main>
  );
}
