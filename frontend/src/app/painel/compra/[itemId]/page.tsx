"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, ButtonLink, Loading, Notice, PageTitle } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { discountCents, errorMessage, formatMoney, type Checkout, type Order } from "@/lib/orders";

function CheckoutForm({ itemId }: { itemId: string }) {
  const router = useRouter();
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [loadError, setLoadError] = useState("");
  const [points, setPoints] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<Checkout>(`/api/orders/checkout/${encodeURIComponent(itemId)}/`)
      .then((data) => active && setCheckout(data))
      .catch((reason) => {
        if (!active) return;
        setLoadError(reason instanceof ApiError && reason.status === 404 ? "Item não encontrado no catálogo." : errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [itemId]);

  if (loadError) return <main className="container-page flex-1 py-12"><Notice tone="error" role="alert">{loadError}</Notice></main>;
  if (!checkout) return <main className="container-page flex-1 py-12"><Loading>Carregando resumo…</Loading></main>;

  const { item, points: wallet } = checkout;
  const priceCents = Math.round(Number(item.sale_price) * 100);
  const usedPoints = Math.min(Math.max(0, points), wallet.max_points);
  const discount = discountCents(usedPoints, wallet.point_value);
  const pending = checkout.pending_order;
  const pendingOther = pending && pending.item.id !== item.id;
  const limitPercent = Math.round(Number(wallet.max_discount_rate) * 100);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const order = await apiFetch<Order>("/api/orders/", { method: "POST", body: { item: item.id, points: usedPoints } });
      router.push(`/painel/pedidos/${order.id}/`);
    } catch (reason) {
      setError(errorMessage(reason));
      setBusy(false);
    }
  }

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page py-8 sm:py-10">
          <PageTitle eyebrow="Compra" title="Resumo da compra" dark />
        </div>
      </section>

      <div className="container-page grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <section className="card-white p-5 sm:p-7">
          <h2 className="display text-3xl">Item</h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div><dt className="font-mono text-xs text-slate">Categoria</dt><dd>{item.category_name}</dd></div>
            <div><dt className="font-mono text-xs text-slate">Conservação</dt><dd>{item.condition_level_label}</dd></div>
            <div className="sm:col-span-2"><dt className="font-mono text-xs text-slate">Descrição</dt><dd className="whitespace-pre-wrap wrap-anywhere">{item.description}</dd></div>
            <div><dt className="font-mono text-xs text-slate">Preço</dt><dd className="display text-4xl">{formatMoney(item.sale_price)}</dd></div>
          </dl>
        </section>

        <aside className="space-y-4">
          {pending && (
            <div className="border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              {pendingOther
                ? `Você já tem o pedido #${pending.id} aguardando pagamento. Pague ou cancele esse pedido antes de iniciar outra compra.`
                : `Este item já está reservado para você no pedido #${pending.id}.`}
              <Link href={`/painel/pedidos/${pending.id}/`} className="mt-2 block font-medium underline">Ver pedido</Link>
            </div>
          )}

          {!item.available && !pending ? (
            <div className="card-white p-5">
              <Notice tone="error" role="alert">Este item está reservado ou já foi vendido.</Notice>
            </div>
          ) : !pending && (
            <form onSubmit={submit} className="bg-ink p-5 text-bone sm:p-6">
              <h2 className="font-mono text-xs text-mist">Desconto em pontos</h2>
              <p className="mt-2 text-sm text-mist">
                Saldo disponível: {wallet.available.toLocaleString("pt-BR")} pontos
                {wallet.committed > 0 && ` (${wallet.committed.toLocaleString("pt-BR")} comprometidos)`}.
                Cada ponto vale {formatMoney(wallet.point_value)}; o desconto vai até {limitPercent}% do preço.
              </p>
              <label htmlFor="points" className="mt-4 block font-mono text-sm">Pontos a usar (máximo {wallet.max_points.toLocaleString("pt-BR")})</label>
              <input id="points" type="number" inputMode="numeric" min={0} max={wallet.max_points} step={1}
                className="input mt-2" value={points} disabled={wallet.max_points === 0}
                onChange={(e) => setPoints(Number(e.target.value) || 0)} />
              {wallet.max_points > 0 && (
                <button type="button" className="mt-2 text-sm text-lime underline" onClick={() => setPoints(wallet.max_points)}>
                  Usar o máximo
                </button>
              )}
              <dl className="mt-5 space-y-2 border-t border-ink-line pt-4 text-sm">
                <div className="flex justify-between"><dt>Preço</dt><dd>{formatMoney(item.sale_price)}</dd></div>
                <div className="flex justify-between"><dt>Desconto</dt><dd>− {formatMoney(discount / 100)}</dd></div>
                <div className="flex justify-between text-lg font-medium"><dt>Total via Pix</dt><dd className="text-lime">{formatMoney((priceCents - discount) / 100)}</dd></div>
              </dl>
              <p className="mt-4 text-xs text-mist">
                O item fica reservado por {checkout.reservation_minutes} minutos aguardando o Pix. Os pontos só são debitados quando o pagamento for confirmado.
              </p>
              {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
              <Button type="submit" className="mt-4 w-full" disabled={busy}>{busy ? "Reservando…" : "Reservar e continuar"}</Button>
            </form>
          )}
          <ButtonLink href="/painel/pedidos/" variant="outline">Meus pedidos</ButtonLink>
        </aside>
      </div>
    </main>
  );
}

export default function CheckoutPage() {
  const { itemId } = useParams<{ itemId: string }>();
  return <CheckoutForm key={itemId} itemId={itemId} />;
}
