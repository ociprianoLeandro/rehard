"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DonationListRow } from "@/components/donations/donation-list-row";
import { Button, ButtonLink, Loading, Notice, PageTitle, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate, type DonationList } from "@/lib/donations";
import { formatMoney, type OrderList } from "@/lib/orders";

type CurrentUser = {
  name: string;
  email: string;
  role: "USER" | "TECHNICIAN" | "ADMIN";
};

type Wallet = { balance: number; available: number; committed: number };
type Dashboard = {
  user: CurrentUser;
  donations: DonationList | null;
  wallet: Wallet | null;
  orders: OrderList | null;
};

const points = new Intl.NumberFormat("pt-BR");

export default function PainelPage() {
  const router = useRouter();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadPanel() {
      const [account, history, balance, purchases] = await Promise.allSettled([
        apiFetch<CurrentUser>("/api/auth/me/"),
        apiFetch<DonationList>("/api/donations/"),
        apiFetch<Wallet>("/api/wallet/"),
        apiFetch<OrderList>("/api/orders/"),
      ]);
      if (!active) return;

      if (account.status === "rejected") {
        if (account.reason instanceof ApiError && [401, 403].includes(account.reason.status)) {
          router.replace("/login/");
        } else {
          setError(true);
        }
        return;
      }

      setData({
        user: account.value,
        donations: history.status === "fulfilled" ? history.value : null,
        wallet: balance.status === "fulfilled" ? balance.value : null,
        orders: purchases.status === "fulfilled" ? purchases.value : null,
      });
    }
    void loadPanel();
    return () => { active = false; };
  }, [attempt, router]);

  if (!data) {
    return (
      <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
        <PageTitle title="Meu painel" size="md" />
        {error ? (
          <>
            <Notice tone="error" role="alert" className="mt-6">Não foi possível carregar o painel.</Notice>
            <Button className="mt-4" variant="outline" onClick={() => {
              setError(false);
              setAttempt((current) => current + 1);
            }}>Tentar novamente</Button>
          </>
        ) : <Loading skeleton className="mt-6">Carregando painel…</Loading>}
      </main>
    );
  }

  const { user, donations, wallet, orders } = data;
  const firstName = user.name.trim().split(/\s+/)[0];
  const awaitingDelivery = donations?.results.find(({ status }) => status === "REGISTERED");
  const pendingOrder = orders?.results.find(({ status }) => status === "AWAITING_PAYMENT");

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <PageTitle title={firstName ? `Olá, ${firstName}.` : "Meu painel"} size="md" />
          <p className="mt-1 wrap-anywhere text-sm text-slate">{user.email}</p>
        </div>
        <ButtonLink href="/painel/doacoes/nova/">Registrar doação <span aria-hidden="true">→</span></ButtonLink>
      </header>

      {user.role === "TECHNICIAN" && (
        <section className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5" aria-labelledby="panel-lab">
          <h2 id="panel-lab" className="text-lg font-semibold">Laboratório</h2>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/painel/laboratorio/triagem/" variant="dark">Fila de triagem</ButtonLink>
            <ButtonLink href="/painel/laboratorio/" variant="outline">Reparos e reciclagem</ButtonLink>
          </div>
        </section>
      )}

      <section className="focus-on-dark mt-6 rounded-surface bg-ink p-4 text-bone sm:p-6" aria-labelledby="panel-wallet">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="panel-wallet" className="text-lg font-semibold">Carteira de pontos</h2>
          <ButtonLink href="/painel/carteira/" variant="outline-dark" size="sm">Ver extrato <span aria-hidden="true">→</span></ButtonLink>
        </div>
        {wallet ? (
          <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-ink-line pt-4 min-[490px]:grid-cols-3">
            <div className="col-span-2 min-w-0 min-[490px]:col-span-1">
              <dt className="font-medium text-mist">Disponíveis para compras</dt>
              <dd className="mt-1 wrap-anywhere text-4xl font-bold tabular-nums tracking-tight text-white">
                {points.format(wallet.available)} <span className="text-sm font-medium text-mist">pts</span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-mist">Saldo total</dt>
              <dd className="mt-1 wrap-anywhere text-2xl font-semibold tabular-nums">{points.format(wallet.balance)} <span className="text-sm text-mist">pts</span></dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-mist">Em reserva</dt>
              <dd className="mt-1 wrap-anywhere text-2xl font-semibold tabular-nums">{points.format(wallet.committed)} <span className="text-sm text-mist">pts</span></dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-mist">Não foi possível carregar os saldos.</p>
        )}
      </section>

      {(awaitingDelivery || pendingOrder) && (
        <section className="mt-7" aria-labelledby="panel-next-actions">
          <h2 id="panel-next-actions" className="section-title">Próximas ações</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {awaitingDelivery && (
              <li className="flex flex-col items-start justify-between gap-2 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="font-semibold">Entregar equipamento</p>
                  <p className="mt-1 text-sm text-slate">Doação #{awaitingDelivery.id} · João Pessoa, PB</p>
                </div>
                <ButtonLink href={`/painel/doacoes/${awaitingDelivery.id}/`} variant="outline" size="sm">Ver orientações de entrega</ButtonLink>
              </li>
            )}
            {pendingOrder && (
              <li className="flex flex-col items-start justify-between gap-2 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="font-semibold">Acompanhar pedido</p>
                  <p className="mt-1 text-sm text-slate">
                    Pedido #{pendingOrder.id} · {pendingOrder.status_label}
                  </p>
                </div>
                <ButtonLink href={`/painel/pedidos/${pendingOrder.id}/`} variant="outline" size="sm">Ver pedido</ButtonLink>
              </li>
            )}
          </ul>
        </section>
      )}

      <div className="mt-7 grid items-start gap-7 xl:grid-cols-2">
        <section className="min-w-0" aria-labelledby="panel-donations">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <h2 id="panel-donations" className="section-title">Doações recentes</h2>
            <Link href="/painel/doacoes/" className="link-underline inline-flex min-h-9 items-center text-sm font-medium">Ver histórico</Link>
          </div>
          {donations?.results.length ? (
            <ul className="divide-y divide-line border-b border-line">
              {donations.results.slice(0, 3).map((donation) => <DonationListRow key={donation.id} donation={donation} />)}
            </ul>
          ) : donations ? (
            <p className="py-4 text-sm leading-relaxed text-slate">Você ainda não registrou doações. Após o cadastro, acompanhe por aqui a entrega e a triagem.</p>
          ) : (
            <Notice tone="warning" className="mt-3">Não foi possível carregar as doações recentes.</Notice>
          )}
        </section>

        <section className="min-w-0" aria-labelledby="panel-orders">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <h2 id="panel-orders" className="section-title">Pedidos recentes</h2>
            <Link href="/painel/pedidos/" className="link-underline inline-flex min-h-9 items-center text-sm font-medium">Ver todos</Link>
          </div>
          {orders?.results.length ? (
            <ul className="divide-y divide-line border-b border-line">
              {orders.results.slice(0, 3).map((order) => (
                <li key={order.id}>
                  <Link href={`/painel/pedidos/${order.id}/`} className="group flex flex-wrap items-center justify-between gap-2 py-4 hover:bg-paper-2 focus-visible:-outline-offset-2">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 wrap-anywhere text-sm font-semibold group-hover:underline group-hover:underline-offset-4">{order.item.description}</span>
                      <span className="mt-1 block wrap-anywhere text-xs text-slate">
                        #{order.id} · {formatMoney(order.total)} · <time dateTime={order.created_at}>{formatDonationDate(order.created_at)}</time>
                      </span>
                    </span>
                    <StatusPill status={order.status_label} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : orders ? (
            <div className="py-4 text-sm text-slate">
              <p>Você ainda não fez pedidos.</p>
              <Link href="/catalogo/" className="link-underline mt-2 inline-flex min-h-9 items-center font-semibold text-ink">Explorar o catálogo</Link>
            </div>
          ) : (
            <Notice tone="warning" className="mt-3">Não foi possível carregar os pedidos recentes.</Notice>
          )}
        </section>
      </div>
    </main>
  );
}
