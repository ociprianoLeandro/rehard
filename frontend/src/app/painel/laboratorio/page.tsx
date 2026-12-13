"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, ButtonLink, EmptyState, Loading, Notice, StatusPill, cn } from "@/components/ui";
import { ConditionBadge } from "@/components/catalog/condition-badge";
import { LaboratoryHeading } from "@/components/laboratory";
import { TechnicianOnly } from "@/components/technician-only";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/triage";

type Item = {
  id: number;
  donation: number;
  category_name: string;
  description: string;
  condition_level: "A" | "B" | "C" | "D";
  status: string;
  status_label: string;
  requires_data_wipe: boolean;
  data_wiped_at: string | null;
  data_wipe_notes: string;
  updated_at: string;
};

type ItemDetail = Item & {
  repair_updates: { id: number; technician_name: string; note: string; created_at: string }[];
  status_history: {
    id: number;
    to_status: string;
    changed_by_name: string | null;
    note: string;
    created_at: string;
  }[];
  recycling_record: {
    id: number;
    technician_name: string;
    description: string;
    recycled_at: string;
  } | null;
};

const FILTERS = [
  { value: "IN_REPAIR", label: "Em reparo" },
  { value: "IDENTIFIED", label: "Identificados" },
  { value: "IN_STOCK", label: "Em estoque" },
  { value: "RECYCLED", label: "Reciclados" },
  { value: "", label: "Todos" },
];

const WIPE_STATUSES = ["IDENTIFIED", "IN_REPAIR", "IN_STOCK"];
const ACTION_CONFIRMATIONS = {
  "data-wipe": "Apagamento seguro registrado.",
  "repair-updates": "Andamento do reparo registrado.",
  "complete-repair": "Reparo concluído. Item encaminhado ao estoque.",
  "unviable-repair": "Reparo inviável registrado. Item encaminhado à reciclagem.",
  recycle: "Reciclagem registrada.",
};

// O histórico vem com o código do status; a tela mostra o rótulo usado no resto do painel.
const STATUS_LABELS: Record<string, string> = {
  IDENTIFIED: "Identificado",
  IN_REPAIR: "Em reparo",
  IN_STOCK: "Em estoque",
  LISTED: "No catálogo",
  RESERVED: "Reservado",
  SOLD: "Vendido",
  RECYCLED: "Reciclado",
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function normalizeSearch(value: string) {
  return value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
}

export default function LaboratorioPage() {
  return <TechnicianOnly><Workbench /></TechnicianOnly>;
}

function Workbench() {
  const [filter, setFilter] = useState("IN_REPAIR");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const detailRef = useRef<HTMLElement>(null);
  const terms = normalizeSearch(search).split(/\s+/).filter(Boolean);
  const matches = items?.filter((item) => {
    const searchable = normalizeSearch(`#${item.id} doação #${item.donation} ${item.category_name} ${item.description}`);
    return terms.every((term) => searchable.includes(term));
  });

  function select(id: number) {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1279px)").matches) {
      requestAnimationFrame(() => {
        detailRef.current?.focus({ preventScroll: true });
        detailRef.current?.scrollIntoView({ block: "start" });
      });
    }
  }

  function choose(value: string) {
    if (filter === value) return;
    setFilter(value);
    setItems(null);
    setListError(null);
    setSelectedId(null);
  }

  function navigateFilters(event: KeyboardEvent, index: number) {
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: FILTERS.length - index - 1 };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const next = (index + offset + FILTERS.length) % FILTERS.length;
    choose(FILTERS[next].value);
    document.getElementById(`workbench-tab-${next}`)?.focus();
  }

  useEffect(() => {
    let active = true;
    const query = filter ? `?status=${filter}` : "";
    apiFetch<Item[]>(`/api/laboratory/items/${query}`)
      .then((result) => {
        if (!active) return;
        setItems(result);
        setListError(null);
      })
      .catch((reason) => {
        if (active) setListError(errorMessage(reason));
      });
    return () => { active = false; };
  }, [filter, attempt]);

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
      <LaboratoryHeading
        title="Laboratório"
        description="Acompanhe a bancada, registre o apagamento seguro e encaminhe itens à reciclagem."
        action={<ButtonLink href="/painel/laboratorio/triagem/" variant="outline" size="sm">Fila de triagem</ButtonLink>}
      />

      <div className="card-white mb-5 p-3 sm:p-4">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtrar por status">
          {FILTERS.map((f, index) => (
            <button
              key={f.value}
              id={`workbench-tab-${index}`}
              type="button"
              role="tab"
              tabIndex={filter === f.value ? 0 : -1}
              aria-selected={filter === f.value}
              aria-controls="workbench-results"
              onClick={() => choose(f.value)}
              onKeyDown={(event) => navigateFilters(event, index)}
              className={cn(
                "min-h-10 rounded-md px-2.5 text-sm font-medium transition-colors",
                filter === f.value ? "bg-lime-soft text-lime-dark" : "text-slate hover:bg-paper-2 hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div id="workbench-results" role="tabpanel" aria-labelledby={`workbench-tab-${FILTERS.findIndex((f) => f.value === filter)}`}>
        {listError && (
          <Notice tone="error" role="alert" className="mb-6">
            {listError}
            <Button variant="outline" size="sm" className="mt-2 block" onClick={() => {
              setListError(null);
              setAttempt((count) => count + 1);
            }}>Tentar novamente</Button>
          </Notice>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.86fr)_minmax(0,1.4fr)]">
          <section aria-labelledby="workbench-items" className="card-white min-w-0 overflow-hidden">
            <div className="border-b border-line p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="workbench-items" className="font-semibold">Itens da bancada</h2>
                {matches && <p className="text-xs text-slate">{matches.length === 1 ? "1 item" : `${matches.length} itens`}</p>}
              </div>
              <label htmlFor="workbench-search" className="sr-only">Buscar itens</label>
              <input id="workbench-search" type="search" className="input mt-3" value={search} placeholder="Buscar por item, categoria ou doação"
                onChange={(event) => setSearch(event.target.value)} />
            </div>
            {items === null && !listError && <Loading className="p-4">Carregando itens…</Loading>}
            {matches?.length === 0 && (
              <p className="p-4 text-sm text-slate">{search.trim() ? "Nenhum item corresponde à busca." : "Nenhum item com este status."}</p>
            )}
            {matches && matches.length > 0 && (
                <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto xl:max-h-[calc(100vh-17rem)]">
                  {matches.map((item) => {
                    const selected = selectedId === item.id;
                    const wipePending = item.requires_data_wipe && !item.data_wiped_at && WIPE_STATUSES.includes(item.status);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => select(item.id)}
                          aria-current={selected}
                          className={cn(
                            "group flex w-full flex-wrap items-start gap-2 border-l-3 p-3 text-left text-sm transition-colors focus-visible:outline-offset-[-3px] sm:p-4",
                            selected ? "border-lime-dark bg-lime-soft" : "border-transparent hover:bg-paper-2",
                          )}
                        >
                          <span className="min-w-0 flex-1 basis-[10rem]">
                            <span className="block font-medium">
                              #{item.id} · {item.category_name}
                            </span>
                            <span className="mt-1 line-clamp-1 block wrap-anywhere text-slate">{item.description}</span>
                          </span>
                          <span className="flex flex-wrap items-center gap-1">
                            <ConditionBadge level={item.condition_level} />
                            <StatusPill status={item.status_label} />
                          </span>
                          {wipePending && <span className="basis-full text-xs font-medium text-amber-900">Apagamento pendente</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
            )}
          </section>

          <section ref={detailRef} tabIndex={-1} aria-label="Detalhe do item" className="min-w-0 scroll-mt-20">
            {selectedId === null ? (
              <EmptyState title="Detalhes do item">
                Selecione um registro para consultar o histórico e as ações disponíveis.
              </EmptyState>
            ) : (
              <ItemPanel key={selectedId} itemId={selectedId} onChanged={() => setAttempt((count) => count + 1)} />
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function ItemPanel({ itemId, onChanged }: { itemId: number; onChanged: () => void }) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [note, setNote] = useState("");
  const [wipeNotes, setWipeNotes] = useState("");
  const submitting = useRef(false);

  useEffect(() => {
    apiFetch<ItemDetail>(`/api/laboratory/items/${itemId}/`)
      .then(setItem)
      .catch((err) => setError(errorMessage(err)));
  }, [itemId]);

  async function run(action: keyof typeof ACTION_CONFIRMATIONS, body: Record<string, string>, clear: () => void) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    setSuccess("");
    try {
      const updated = await apiFetch<ItemDetail>(
        `/api/laboratory/items/${itemId}/${action}/`,
        { method: "POST", body },
      );
      setItem(updated);
      clear();
      setSuccess(ACTION_CONFIRMATIONS[action]);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (!item) {
    return error ? (
      <Notice tone="error" role="alert">{error}</Notice>
    ) : (
      <Loading>Carregando...</Loading>
    );
  }

  const inRepair = item.status === "IN_REPAIR";
  const canRecycle = item.status === "IDENTIFIED" && item.condition_level === "D";
  const needsWipe =
    item.requires_data_wipe && !item.data_wiped_at && WIPE_STATUSES.includes(item.status);
  const clearNote = () => setNote((current) => current === note ? "" : current);

  return (
    <article className="card-white" aria-busy={busy}>
      <header className="border-b border-line p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight wrap-anywhere">
            #{item.id} · {item.category_name}
          </h2>
          <StatusPill status={item.status_label} />
        </div>
        <p className="mt-2 font-mono text-xs text-slate">
          Nível {item.condition_level} · {item.status_label} · Doação #{item.donation}
        </p>
        <p className="mt-3 whitespace-pre-line wrap-anywhere leading-relaxed">{item.description}</p>
        <Link href={`/painel/laboratorio/triagem/${item.donation}/`} className="mt-3 inline-block text-sm font-medium text-lime-dark hover:underline">Ver doação de origem</Link>
      </header>

      <div className="space-y-5 p-5">
        {(item.requires_data_wipe || item.recycling_record) && (
          <dl className="grid gap-3 sm:grid-cols-2">
            {item.requires_data_wipe && (
              <div className={cn("border p-3", item.data_wiped_at ? "border-lime bg-lime-soft" : "border-amber-300 bg-amber-50")}>
                <dt className="data-label">Apagamento seguro</dt>
                <dd className="mt-1 text-sm wrap-anywhere">
                  {item.data_wiped_at
                    ? `registrado em ${formatDate(item.data_wiped_at)} (${item.data_wipe_notes})`
                    : "pendente"}
                </dd>
              </div>
            )}
            {item.recycling_record && (
              <div className="border border-line bg-paper-2 p-3 sm:col-span-2">
                <dt className="data-label">Destino final</dt>
                <dd className="mt-1 text-sm wrap-anywhere">
                  <strong>Reciclagem:</strong> enviado em {formatDate(item.recycling_record.recycled_at)} por{" "}
                  {item.recycling_record.technician_name}. {item.recycling_record.description}
                </dd>
              </div>
            )}
          </dl>
        )}

        {error && (
          <Notice tone="error" role="alert">{error}</Notice>
        )}
        {success && <Notice tone="success" role="status">{success}</Notice>}

        {needsWipe && (
          <form
            className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run("data-wipe", { notes: wipeNotes }, () => setWipeNotes(""));
            }}
          >
            <label htmlFor="wipe" className="label">
              Procedimento de apagamento seguro
            </label>
            <input
              id="wipe"
              required
              maxLength={255}
              value={wipeNotes}
              onChange={(e) => setWipeNotes(e.target.value)}
              placeholder="Ex.: sobrescrita em 3 passagens"
              className="input"
            />
            <Button type="submit" variant="dark" disabled={busy}>
              {busy ? "Salvando…" : "Registrar apagamento"}
            </Button>
          </form>
        )}

        {(inRepair || canRecycle) && (
          <div className="space-y-3">
            <label htmlFor="note" className="label">
              {inRepair ? "Observação do reparo" : "Observação da reciclagem"}
            </label>
            <textarea
              id="note"
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="input resize-y"
            />
            <div className="flex flex-wrap gap-2">
              {inRepair && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy || !note.trim()}
                    onClick={() => run("repair-updates", { note }, clearNote)}
                  >
                    Registrar andamento
                  </Button>
                  <Button
                    disabled={busy || !note.trim()}
                    onClick={() => run("complete-repair", { note }, clearNote)}
                  >
                    Reparo concluído
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy || !note.trim()}
                    onClick={() => run("unviable-repair", { note }, clearNote)}
                  >
                    Reparo inviável
                  </Button>
                </>
              )}
              {canRecycle && (
                <Button
                  variant="dark"
                  disabled={busy || !note.trim()}
                  onClick={() => run("recycle", { description: note }, clearNote)}
                >
                  Enviar à reciclagem
                </Button>
              )}
            </div>
          </div>
        )}

        {item.repair_updates.length > 0 && (
          <div>
            <h3 className="data-label">Andamento do reparo</h3>
            <ol className="mt-3 space-y-3 border-l-2 border-lime pl-4">
              {item.repair_updates.map((u) => (
                <li key={u.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-lime-dark" aria-hidden="true" />
                  <span className="font-mono text-xs text-slate">
                    {formatDate(u.created_at)} · {u.technician_name}
                  </span>
                  <span className="mt-1 block wrap-anywhere">{u.note}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div>
          <h3 className="data-label">Histórico</h3>
          <ol className="mt-3 divide-y divide-line border-y border-line">
            {item.status_history.map((h) => (
              <li key={h.id} className="grid gap-1 py-2 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
                <span className="font-mono text-xs text-slate">{formatDate(h.created_at)}</span>
                <span className="wrap-anywhere">
                  <span className="font-medium">{STATUS_LABELS[h.to_status] ?? h.to_status}</span>
                  {h.changed_by_name ? <span className="text-slate"> · {h.changed_by_name}</span> : ""}
                  {h.note ? <span className="text-slate"> — {h.note}</span> : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </article>
  );
}
