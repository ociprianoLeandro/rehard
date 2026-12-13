"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LaboratoryHeading } from "@/components/laboratory";
import { useQueuePreferences } from "@/components/laboratory/queue-preferences";
import { Button, ButtonLink, EmptyState, Loading, Notice, Pagination, StatusPill, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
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
  { value: "CANCELLED", label: "Canceladas" },
];

function queueUrl(status: string, search: string, page: string) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  if (page) params.set("page", page);
  return params.size ? `${LIST_URL}?${params}` : LIST_URL;
}

export default function TriageQueuePage() {
  const [preferences, setPreferences] = useQueuePreferences();
  const { status: filter, search: appliedSearch, page: pageNumber } = preferences;
  const [search, setSearch] = useState(appliedSearch);
  const requestUrl = queueUrl(filter, appliedSearch, pageNumber);
  const [page, setPage] = useState<QueuePage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiFetch<QueuePage>(requestUrl)
      .then((result) => active && setPage(result))
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 404 && pageNumber) {
          setPreferences((current) => ({ ...current, page: "" }));
        } else {
          setError(errorMessage(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [requestUrl, attempt, pageNumber, setPreferences]);

  function load(status: string, query: string, nextPage = "") {
    if (status === filter && query === appliedSearch && nextPage === pageNumber) return;
    setPage(null);
    setError("");
    setPreferences({ status, search: query, page: nextPage });
  }

  function navigate(url: string) {
    const page = new URL(url, window.location.origin).searchParams.get("page") ?? "";
    load(filter, appliedSearch, page);
  }

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
      <LaboratoryHeading
        title="Triagem de doações"
        description="Registre recebimentos e acompanhe laudos e destinos em uma única fila."
        action={<ButtonLink href="/painel/laboratorio/" variant="outline" size="sm">Bancada de reparos</ButtonLink>}
      />

      <div className="card-white overflow-hidden">
        <div className="border-b border-line p-3 sm:p-4">
          <form role="search" aria-label="Busca na fila" className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            load(filter, search.trim());
          }}>
            <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
              <label htmlFor="triage-search" className="label">Buscar doação</label>
              <input id="triage-search" type="search" className="input" value={search}
                placeholder="# da doação, equipamento ou doador" onChange={(event) => setSearch(event.target.value)} />
            </div>
            <Button type="submit" variant="dark">Buscar</Button>
            {appliedSearch && (
              <Button variant="ghost" onClick={() => {
                setSearch("");
                load(filter, "");
              }}>Limpar busca</Button>
            )}
          </form>
          <div role="group" aria-label="Filtrar por status" className="mt-4 flex flex-wrap gap-1">
            {filters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => { if (filter !== value) load(value, appliedSearch); }}
                className={cn(
                  "min-h-10 rounded-md px-2.5 text-sm font-medium transition-colors",
                  filter === value ? "bg-lime-soft text-lime-dark" : "text-slate hover:bg-paper-2 hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {!page && !error && (
          <div className="space-y-3 p-4 sm:p-5">
            <Loading>Carregando fila…</Loading>
            <div aria-hidden="true" className="h-20 animate-pulse rounded-md bg-paper-2" />
          </div>
        )}
        {error && (
          <div className="p-4 sm:p-5">
            <Notice tone="error" role="alert">{error}</Notice>
            <Button variant="outline" className="mt-4" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>
              Tentar novamente
            </Button>
          </div>
        )}
        {page && (
          <>
            <p aria-live="polite" className="border-b border-line bg-paper-2 px-4 py-3 text-sm text-slate sm:px-5">
              {page.count === 1 ? "1 doação" : `${page.count.toLocaleString("pt-BR")} doações`}
              {!filter && " · a mais antiga primeiro"}
            </p>
            {page.results.length ? (
              <>
              <div aria-hidden="true" className="hidden grid-cols-[4rem_minmax(0,1fr)_5rem_7.5rem_1rem] gap-x-3 border-b border-line px-5 py-2.5 text-xs font-semibold text-slate md:grid">
                <span>Número</span><span>Equipamento</span><span>Itens</span><span>Situação</span>
              </div>
              <ul className="divide-y divide-line" aria-label="Doações na fila">
                {page.results.map((donation) => (
                  <li key={donation.id}>
                    <Link
                      href={`/painel/laboratorio/triagem/${donation.id}/`}
                      className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 transition-colors hover:bg-paper-2 focus-visible:outline-offset-[-3px] sm:px-5 md:grid-cols-[4rem_minmax(0,1fr)_5rem_7.5rem_1rem]"
                    >
                      <span className="font-mono text-xs text-slate">#{donation.id}</span>
                      <span className="col-span-3 row-start-2 min-w-0 md:col-span-1 md:row-start-auto">
                        <span className="line-clamp-2 wrap-anywhere font-medium">{donation.description}</span>
                        <span className="mt-1 block text-xs text-slate">
                          {donation.category_name} · {donation.donor_name} · {formatDonationDate(donation.created_at)}
                        </span>
                      </span>
                      <span className="col-start-2 row-start-1 text-xs text-slate md:col-start-auto md:row-start-auto">
                        {donation.items_count === 1 ? "1 item" : `${donation.items_count} itens`}
                      </span>
                      <StatusPill
                        status={donation.status_label}
                        className="col-start-3 row-start-1 justify-self-end md:col-start-auto md:row-start-auto md:justify-self-start"
                      />
                      <span className="hidden text-lime-dark md:block" aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
              </>
            ) : (
              <EmptyState className="m-4 sm:m-5" title="Fila vazia">
                {appliedSearch ? `Nenhuma doação encontrada para “${appliedSearch}”.` : "Nenhuma doação neste filtro."}
              </EmptyState>
            )}
            {(page.previous || page.next) && (
              <Pagination label="Paginação da fila" className="border-t border-line p-4 sm:px-5"
                previous={page.previous ? () => navigate(page.previous!) : null} next={page.next ? () => navigate(page.next!) : null} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
