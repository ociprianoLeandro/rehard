"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, Notice, PageTitle, StatusPill } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import type { QueuePage } from "@/lib/triage";

const QUEUE_URL = "/api/laboratory/donations/";

type Counters = {
  registered: number;
  received: number;
  inTriage: number;
  inRepair: number;
};

const cards: { key: keyof Counters; label: string; href: string; action: string }[] = [
  { key: "registered", label: "Aguardando entrega", href: "/painel/laboratorio/triagem/", action: "Ver fila" },
  { key: "received", label: "Recebidas", href: "/painel/laboratorio/triagem/", action: "Iniciar triagem" },
  { key: "inTriage", label: "Em triagem", href: "/painel/laboratorio/triagem/", action: "Continuar" },
  { key: "inRepair", label: "Em reparo", href: "/painel/laboratorio/", action: "Ver reparos" },
];

/** Início do técnico: o que espera o laboratório, no lugar do painel de doador. */
export function TechnicianHome({ name, email }: { name: string; email: string }) {
  const [counters, setCounters] = useState<Counters | null>(null);
  const [queue, setQueue] = useState<QueuePage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const count = (status: string) =>
      apiFetch<QueuePage>(`${QUEUE_URL}?status=${status}`).then((page) => page.count);
    Promise.all([
      count("REGISTERED"),
      count("RECEIVED"),
      count("IN_TRIAGE"),
      apiFetch<unknown[]>("/api/laboratory/items/?status=IN_REPAIR").then((items) => items.length),
      apiFetch<QueuePage>(QUEUE_URL),
    ])
      .then(([registered, received, inTriage, inRepair, open]) => {
        if (!active) return;
        setCounters({ registered, received, inTriage, inRepair });
        setQueue(open);
      })
      .catch(() => active && setError("Não foi possível carregar o resumo do laboratório. Recarregue a página."));
    return () => { active = false; };
  }, []);

  const firstName = name.trim().split(/\s+/)[0] || "equipe";
  const weekday = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const today = weekday.charAt(0).toUpperCase() + weekday.slice(1);

  return (
    <main className="flex-1">
      <section className="tech-grid border-b border-ink-line bg-ink text-bone">
        <div className="container-page pb-8 pt-8 sm:pb-10 sm:pt-12">
          <PageTitle dark eyebrow={today} title={`Olá, ${firstName}.`} />
          <p className="mt-4 wrap-anywhere text-sm text-mist">
            {email} · <span className="text-lime">Técnico do laboratório</span>
          </p>

          <dl className="mt-8 grid gap-px border border-ink-line bg-ink-line sm:grid-cols-2 lg:grid-cols-4">
            {cards.map(({ key, label, href, action }) => (
              <div key={key} className="flex flex-col bg-ink p-5">
                <dt className="font-mono text-xs uppercase tracking-wider text-mist">{label}</dt>
                <dd className="display mt-2 text-5xl text-lime">
                  {counters ? counters[key].toLocaleString("pt-BR") : "—"}
                </dd>
                <dd className="mt-auto pt-3">
                  <Link href={href} className="text-sm underline decoration-lime underline-offset-4 hover:text-lime">
                    {action}<span className="sr-only">: {label.toLowerCase()}</span> <span aria-hidden="true">→</span>
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="container-page py-8 sm:py-10">
        {error && <Notice tone="error" role="alert" className="mb-5">{error}</Notice>}
        <section className="card-white min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="display text-3xl">Próximas da fila</h2>
            <Link href="/painel/laboratorio/triagem/" className="link-underline inline-flex min-h-11 items-center text-sm font-medium">
              Abrir a triagem
            </Link>
          </div>
          {queue && queue.results.length > 0 ? (
            <ul className="mt-5 divide-y divide-line border-t border-line">
              {queue.results.slice(0, 5).map((donation) => (
                <li key={donation.id} className="group flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0 border-l-2 border-line pl-3 transition-colors group-hover:border-lime">
                    <Link href={`/painel/laboratorio/triagem/${donation.id}/`} className="line-clamp-2 wrap-anywhere font-medium hover:underline">
                      {donation.description}
                    </Link>
                    <p className="mt-1 font-mono text-xs text-slate">
                      #{donation.id} · {donation.category_name} · {donation.donor_name} · {formatDonationDate(donation.created_at)}
                    </p>
                  </div>
                  <StatusPill status={donation.status_label} />
                </li>
              ))}
            </ul>
          ) : queue ? (
            <EmptyState className="mt-5" title="Fila em dia.">Nenhuma doação esperando o laboratório.</EmptyState>
          ) : (
            !error && <p className="mt-5 text-sm text-slate">Carregando fila…</p>
          )}
        </section>
      </div>
    </main>
  );
}
