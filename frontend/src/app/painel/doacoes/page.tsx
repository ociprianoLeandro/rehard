"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DonationListRow } from "@/components/donations/donation-list-row";
import { Button, ButtonLink, EmptyState, Loading, Notice, PageTitle, Pagination, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import type { DonationList } from "@/lib/donations";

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
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <PageTitle title="Minhas doações" size="md" />
          <p className="mt-2 text-sm text-slate">Consulte o status de entrega e triagem dos seus equipamentos.</p>
        </div>
        <ButtonLink href="/painel/doacoes/nova/">Nova doação <span aria-hidden="true">↗</span></ButtonLink>
      </header>

      <div role="group" aria-label="Filtrar por status" className="mt-7 flex flex-wrap gap-2 border-t border-line pt-5">
        {statusFilters.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={selectedStatus === value}
            onClick={() => filterStatus(value)}
            className={cn(
              "min-h-10 rounded-full border px-3 py-2 text-sm font-medium transition-colors",
              selectedStatus === value
                ? "border-lime-dark bg-lime-soft text-ink"
                : "border-line bg-white text-slate hover:border-lime-dark hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="pt-5" aria-busy={!page && !error}>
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
        {!page && !error && <Loading skeleton>Carregando doações…</Loading>}

        {page && page.results.length === 0 && (
          <EmptyState
            title={selectedStatus ? "Nenhuma doação com este status" : "Você ainda não cadastrou uma doação"}
            action={selectedStatus ? (
              <Button variant="outline" onClick={() => filterStatus("")}>Ver todas as doações</Button>
            ) : <ButtonLink href="/painel/doacoes/nova/">Cadastrar doação</ButtonLink>}
          >
            {!selectedStatus && "Depois de cadastrar um equipamento, acompanhe por aqui o recebimento e a triagem."}
          </EmptyState>
        )}

        {page && page.results.length > 0 && (
          <>
            <p role="status" className="mb-3 text-sm text-slate">
              {page.count.toLocaleString("pt-BR")} {page.count === 1 ? "doação" : "doações"}
            </p>
            <ul className="card-white divide-y divide-line" aria-label="Doações cadastradas">
              {page.results.map((donation) => <DonationListRow key={donation.id} donation={donation} />)}
            </ul>
            {(previousPage || nextPage) && (
              <Pagination
                label="Páginas de doações"
                className="mt-5"
                previous={previousPage ? () => loadPage(previousPage) : null}
                next={nextPage ? () => loadPage(nextPage) : null}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
