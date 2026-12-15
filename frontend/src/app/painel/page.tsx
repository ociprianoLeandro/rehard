"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ButtonLink, EmptyState, Loading, Notice, PageTitle, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate, type DonationList } from "@/lib/donations";

type CurrentUser = {
  name: string;
  email: string;
  role: "USER" | "TECHNICIAN" | "ADMIN";
};

const roleLabels: Record<CurrentUser["role"], string> = {
  USER: "Usuário",
  TECHNICIAN: "Técnico",
  ADMIN: "Administrador",
};

export default function PainelPage() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [donations, setDonations] = useState<DonationList | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadPanel() {
      const [account, history, wallet] = await Promise.allSettled([
        apiFetch<CurrentUser>("/api/auth/me/"),
        apiFetch<DonationList>("/api/donations/"),
        apiFetch<{ balance: number }>("/api/wallet/"),
      ]);
      if (!active) return;

      if (account.status === "rejected") {
        if (account.reason instanceof ApiError && [401, 403].includes(account.reason.status)) {
          router.replace("/login/");
        } else {
          setError("Não foi possível carregar o painel. Recarregue a página para tentar novamente.");
        }
        return;
      }

      // O administrador tem área própria, com a operação inteira (RH-18).
      if (account.value.role === "ADMIN") {
        router.replace("/gestao/");
        return;
      }

      setUser(account.value);
      if (history.status === "fulfilled") setDonations(history.value);
      if (wallet.status === "fulfilled") setBalance(wallet.value.balance);
    }
    void loadPanel();
    return () => { active = false; };
  }, [router]);

  if (!user) {
    return (
      <main className="container-page py-12">
        <PageTitle title="Meu painel" />
        {error
          ? <Notice tone="error" role="alert" className="mt-6">{error}</Notice>
          : <Loading className="mt-6">Carregando painel…</Loading>}
      </main>
    );
  }

  const firstName = user.name.split(/\s+/)[0];
  const weekday = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const today = weekday.charAt(0).toUpperCase() + weekday.slice(1);

  return (
    <main className="flex-1">
      <section className="tech-grid border-b border-ink-line bg-ink text-bone">
        <div className="container-page pb-8 pt-8 sm:pb-10 sm:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <PageTitle dark eyebrow={today} title={`Olá, ${firstName}.`} />
              <p className="mt-4 wrap-anywhere text-sm text-mist">
                {user.email} · <span className="text-lime">{roleLabels[user.role]}</span>
              </p>
            </div>
            <ButtonLink href="/painel/doacoes/nova/" size="lg">Registrar doação <span aria-hidden="true">→</span></ButtonLink>
          </div>

          <dl className="mt-8 grid gap-px border border-ink-line bg-ink-line sm:grid-cols-3">
            <div className="bg-ink p-5">
              <dt className="font-mono text-xs uppercase tracking-wider text-mist">Saldo de pontos</dt>
              <dd className="mt-2 flex flex-wrap items-end justify-between gap-3">
                <span className="display text-5xl text-lime">{balance === null ? "—" : balance.toLocaleString("pt-BR")}</span>
                {balance !== null && (
                  <Link href="/painel/carteira/" className="pb-1 text-sm underline decoration-lime underline-offset-4 hover:text-lime">Ver extrato</Link>
                )}
              </dd>
            </div>
            <div className="bg-ink p-5">
              <dt className="font-mono text-xs uppercase tracking-wider text-mist">Doações registradas</dt>
              <dd className="display mt-2 text-5xl">{donations ? donations.count.toLocaleString("pt-BR") : "—"}</dd>
            </div>
            <div className="bg-ink p-5">
              <dt className="font-mono text-xs uppercase tracking-wider text-mist">Última atualização</dt>
              <dd className="mt-2">
                {donations?.results[0] ? (
                  <span className="flex flex-col gap-2">
                    <StatusPill status={donations.results[0].status_label} />
                    <span className="font-mono text-xs text-mist">Doação #{donations.results[0].id}</span>
                  </span>
                ) : (
                  <span className="text-sm text-mist">Nenhuma doação ainda</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="container-page grid gap-5 py-8 sm:py-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="card-white min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="display text-3xl">Doações recentes</h2>
            <Link href="/painel/doacoes/" className="link-underline inline-flex min-h-11 items-center text-sm font-medium">Ver todas</Link>
          </div>
          {donations && donations.results.length > 0 ? (
            <ul className="mt-5 divide-y divide-line border-t border-line">
              {donations.results.slice(0, 3).map((donation) => (
                <li key={donation.id} className="group flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0 border-l-2 border-line pl-3 transition-colors group-hover:border-lime">
                    <Link href={`/painel/doacoes/${donation.id}/`} className="line-clamp-2 wrap-anywhere font-medium hover:underline">
                      {donation.description}
                    </Link>
                    <p className="mt-1 font-mono text-xs text-slate">
                      #{donation.id} · {donation.category_name} · {formatDonationDate(donation.created_at)}
                    </p>
                  </div>
                  <StatusPill status={donation.status_label} />
                </li>
              ))}
            </ul>
          ) : donations ? (
            <EmptyState
              className="mt-5"
              title="Você ainda não registrou doações."
              action={<ButtonLink href="/painel/doacoes/nova/" variant="outline">Começar agora</ButtonLink>}
            >
              Um computador parado, um HD antigo ou uma placa sem uso já podem ajudar.
            </EmptyState>
          ) : (
            <Notice tone="warning" className="mt-5">Não foi possível carregar as doações recentes.</Notice>
          )}
        </section>
        <aside className="space-y-4">
          {user.role === "TECHNICIAN" && (
            <section className="border border-lime bg-lime-soft p-5">
              <p className="font-mono text-xs uppercase tracking-wider text-lime-dark">Equipe técnica</p>
              <h2 className="display mt-2 text-3xl">Laboratório</h2>
              <p className="mt-3 text-sm leading-relaxed">Receba equipamentos, registre laudos e itens e conclua triagens.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <ButtonLink href="/painel/laboratorio/triagem/" variant="dark">Fila de triagem</ButtonLink>
                <ButtonLink href="/painel/laboratorio/" variant="outline">Reparos e reciclagem</ButtonLink>
              </div>
            </section>
          )}
          <section className="card p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-slate">Entrega</p>
            <h2 className="display mt-2 text-3xl">Vai entregar o equipamento?</h2>
            <p className="mt-3 leading-relaxed text-slate">
              Abra o detalhe da doação para conferir o número e as orientações de entrega em João Pessoa.
            </p>
          </section>
          <section className="card p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-slate">Pontos</p>
            <h2 className="display mt-2 text-3xl">Use no catálogo</h2>
            <p className="mt-3 leading-relaxed text-slate">
              Os pontos de doações concluídas viram desconto na compra de peças recondicionadas.
            </p>
            <Link href="/catalogo/" className="link-underline mt-4 inline-block text-sm font-medium">Explorar o catálogo</Link>
          </section>
        </aside>
      </div>
    </main>
  );
}
