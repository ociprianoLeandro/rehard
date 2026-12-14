"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TechnicianOnly } from "@/components/technician-only";
import { Button, EmptyState, Loading, Notice, PageTitle, StatusPill, cn } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import { errorMessage, type QueuePage } from "@/lib/triage";

const LIST_URL = "/api/laboratory/donations/";

const filters = [
  { value: "", label: "Em aberto" },
  { value: "REGISTERED", label: "Aguardando entrega" },
  { value: "RECEIVED", label: "Recebidas" },
  { value: "IN_TRIAGE", label: "Em triagem" },
  { value: "COMPLETED", label: "Concluídas" },
  { value: "RECYCLED", label: "Recicladas" },
];

function Queue() {
  const [filter, setFilter] = useState("");
  const [requestUrl, setRequestUrl] = useState(LIST_URL);
  const [page, setPage] = useState<QueuePage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiFetch<QueuePage>(requestUrl)
      .then((result) => active && setPage(result))
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
    };
  }, [requestUrl, attempt]);

  function load(url: string) {
    if (url === requestUrl) return;
    setPage(null);
    setError("");
    setRequestUrl(url);
  }

  function choose(value: string) {
    setFilter(value);
    load(value ? `${LIST_URL}?status=${value}` : LIST_URL);
  }

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page pt-8 sm:pt-12">
          <PageTitle eyebrow="Laboratório" title="Triagem de doações" dark />
          <div role="group" aria-label="Filtrar por status" className="mt-8 flex flex-wrap gap-1 sm:gap-2">
            {filters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => choose(value)}
                className={cn(
                  "border-b-2 px-2 py-3 text-sm",
                  filter === value ? "border-lime text-bone" : "border-transparent text-mist hover:text-bone",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="container-page py-8">
        {!page && !error && <Loading>Carregando fila…</Loading>}
        {error && (
          <div className="card-white p-5">
            <Notice tone="error" role="alert">{error}</Notice>
            <Button variant="outline" className="mt-4" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>
              Tentar novamente
            </Button>
          </div>
        )}
        {page && (
          <>
            <p className="font-mono text-xs text-slate">
              {page.count === 1 ? "1 doação" : `${page.count.toLocaleString("pt-BR")} doações`}
              {!filter && " · a mais antiga primeiro"}
            </p>
            {page.results.length ? (
              <ul className="mt-4 divide-y divide-line border border-line bg-white">
                {page.results.map((donation) => (
                  <li key={donation.id}>
                    <Link
                      href={`/painel/laboratorio/triagem/${donation.id}/`}
                      className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-l-4 border-transparent p-4 transition-colors hover:border-l-lime hover:bg-paper-2 md:grid-cols-[5rem_minmax(0,1fr)_9rem_8rem]"
                    >
                      <span className="font-mono text-sm">#{donation.id}</span>
                      <span className="col-span-3 row-start-2 min-w-0 md:col-span-1 md:row-start-auto">
                        <span className="line-clamp-2 wrap-anywhere font-medium">{donation.description}</span>
                        <span className="mt-1 block font-mono text-xs text-slate">
                          {donation.category_name} · {donation.donor_name} · {formatDonationDate(donation.created_at)}
                        </span>
                      </span>
                      <span className="col-start-2 row-start-1 font-mono text-xs text-slate md:col-start-auto md:row-start-auto">
                        {donation.items_count === 1 ? "1 item" : `${donation.items_count} itens`}
                      </span>
                      <StatusPill
                        status={donation.status_label}
                        className="col-start-3 row-start-1 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState className="mt-4" title="Fila vazia">Nenhuma doação neste filtro.</EmptyState>
            )}
            {(page.previous || page.next) && (
              <div className="mt-5 flex gap-3">
                <Button variant="outline" size="sm" disabled={!page.previous} onClick={() => page.previous && load(page.previous)}>
                  Anterior
                </Button>
                <Button variant="outline" size="sm" disabled={!page.next} onClick={() => page.next && load(page.next)}>
                  Próxima
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function TriageQueuePage() {
  return (
    <TechnicianOnly>
      <Queue />
    </TechnicianOnly>
  );
}
