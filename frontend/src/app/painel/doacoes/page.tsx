"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink, Loading, Notice, PageTitle, StatusPill, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate, type DonationList } from "@/lib/donations";

const LIST_URL = "/api/donations/";

const statusFilters = [
  { value: "", label: "Todas" },
  { value: "REGISTERED", label: "Cadastradas" },
  { value: "RECEIVED", label: "Recebidas" },
  { value: "IN_TRIAGE", label: "Em triagem" },
  { value: "COMPLETED", label: "Concluídas" },
  { value: "RECYCLED", label: "Recicladas" },
  { value: "CANCELLED", label: "Canceladas" },
];

const rowGrid = "md:grid-cols-[5.5rem_minmax(0,1fr)_7.5rem_8rem_1.5rem]";

export default function DonationsPage() {
  const router = useRouter();
  const [selectedStatus, setSelectedStatus] = useState("");
  const [requestUrl, setRequestUrl] = useState(LIST_URL);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState<DonationList | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    apiFetch<DonationList>(requestUrl)
      .then((result) => {
        if (active) setPage(result);
      })
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
          router.replace("/login/");
        } else {
          setError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [attempt, requestUrl, router]);

  function loadPage(url: string) {
    if (url === requestUrl) return;
    setPage(null);
    setError(false);
    setRequestUrl(url);
  }

  function filterStatus(value: string) {
    setSelectedStatus(value);
    loadPage(value ? `${LIST_URL}?status=${value}` : LIST_URL);
  }

  const previousPage = page?.previous;
  const nextPage = page?.next;

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page pt-8 sm:pt-12">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <PageTitle title="Minhas doações" dark />
            <ButtonLink href="/painel/doacoes/nova/">Nova doação</ButtonLink>
          </div>

          <div role="group" aria-label="Filtrar por status" className="mt-8 flex flex-wrap gap-1 sm:gap-2">
            {statusFilters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={selectedStatus === value}
                onClick={() => filterStatus(value)}
                className={cn(
                  "min-h-10 border-b-2 px-2 py-2 font-mono text-xs focus-visible:outline-lime sm:px-3",
                  selectedStatus === value
                    ? "border-lime text-bone"
                    : "border-transparent text-mist hover:text-bone",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="container-page py-8 sm:py-10" aria-busy={!page && !error}>
        {error && (
          <div className="card-white p-5 sm:p-6">
            <Notice tone="error" role="alert">Não foi possível carregar suas doações.</Notice>
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() => {
                setError(false);
                setAttempt((current) => current + 1);
              }}
            >
              Tentar novamente
            </Button>
          </div>
        )}
        {!page && !error && <Loading>Carregando doações…</Loading>}

        {page && page.results.length === 0 && (
          <section className="card-white p-5 sm:p-8">
            <h2 className="display text-3xl">
              {selectedStatus ? "Nenhuma doação com este status" : "Você ainda não cadastrou uma doação"}
            </h2>
            {selectedStatus ? (
              <Button type="button" variant="outline" onClick={() => filterStatus("")} className="mt-4">
                Ver todas as doações
              </Button>
            ) : (
              <ButtonLink href="/painel/doacoes/nova/" className="mt-4">Cadastrar doação</ButtonLink>
            )}
          </section>
        )}

        {page && page.results.length > 0 && (
          <>
            <p role="status" className="mb-4 font-mono text-xs text-slate">
              {page.count.toLocaleString("pt-BR")} {page.count === 1 ? "doação" : "doações"}
            </p>
            <div className="card-white">
              <div aria-hidden="true" className={cn("hidden gap-3 bg-line-strong px-5 py-3 font-mono text-xs text-slate md:grid", rowGrid)}>
                <span>Doação</span>
                <span>Equipamento</span>
                <span>Cadastro</span>
                <span>Status</span>
              </div>
              <ul className="divide-y divide-line" aria-label="Doações cadastradas">
                {page.results.map((donation) => (
                  <li key={donation.id}>
                    <Link
                      href={`/painel/doacoes/${donation.id}/`}
                      className={cn(
                        "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink sm:px-5",
                        rowGrid,
                      )}
                    >
                      <span className="break-all font-mono text-xs text-slate">#{donation.id}</span>
                      <span className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-auto">
                        <span className="line-clamp-2 text-base font-medium [overflow-wrap:anywhere]">{donation.description}</span>
                        <span className="mt-1 block font-mono text-xs text-slate [overflow-wrap:anywhere]">{donation.category_name}</span>
                      </span>
                      <time dateTime={donation.created_at} className="font-mono text-xs text-slate">
                        {formatDonationDate(donation.created_at)}
                      </time>
                      <span className="col-start-2 row-start-1 justify-self-end md:col-start-auto md:row-auto md:justify-self-start">
                        <StatusPill status={donation.status_label} />
                      </span>
                      <span aria-hidden="true" className="justify-self-end text-slate">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            {(previousPage || nextPage) && (
              <nav aria-label="Páginas de doações" className="mt-5 flex flex-wrap gap-3">
                {previousPage && (
                  <Button type="button" variant="outline" onClick={() => loadPage(previousPage)}>Anterior</Button>
                )}
                {nextPage && (
                  <Button type="button" variant="outline" onClick={() => loadPage(nextPage)}>Próxima</Button>
                )}
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
