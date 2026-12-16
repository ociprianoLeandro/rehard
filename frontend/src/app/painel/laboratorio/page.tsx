"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ButtonLink, EmptyState, Loading, Notice, PageHero, StatusPill, cn } from "@/components/ui";
import { ConditionBadge } from "@/components/catalog/condition-badge";
import { ApiError, apiFetch } from "@/lib/api";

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

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = err.body?.detail;
    if (Array.isArray(detail)) return detail.join(" ");
    if (typeof detail === "string") return detail;
    if (err.status === 403) return "Apenas técnicos podem fazer esta operação.";
    const first = err.body ? Object.values(err.body)[0] : null;
    if (Array.isArray(first)) return first.join(" ");
    if (typeof first === "string") return first;
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

export default function LaboratorioPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState("IN_REPAIR");
  const [items, setItems] = useState<Item[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);

  function select(id: number) {
    setSelectedId(id);
    // No celular o detalhe fica abaixo da lista; leva o técnico direto até ele.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "start" }));
    }
  }

  useEffect(() => {
    apiFetch<{ role: string }>("/api/auth/me/")
      .then((user) => {
        if (user.role !== "TECHNICIAN") router.replace("/painel/");
        else setReady(true);
      })
      .catch(() => router.replace("/login/"));
  }, [router]);

  const loadItems = useCallback(async () => {
    try {
      const query = filter ? `?status=${filter}` : "";
      setItems(await apiFetch<Item[]>(`/api/laboratory/items/${query}`));
      setListError(null);
    } catch (err) {
      setListError(errorMessage(err));
    }
  }, [filter]);

  useEffect(() => {
    if (!ready) return;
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
  }, [ready, filter]);

  if (!ready) {
    return (
      <main className="container-page flex-1 py-12">
        <Loading>Carregando...</Loading>
      </main>
    );
  }

  return (
    <main className="flex-1 bg-paper">
      <PageHero
        eyebrow="Laboratório · bancada"
        title="Laboratório"
        back={{ href: "/painel/", label: "Voltar ao painel" }}
        description="Acompanhe reparos, registre apagamento seguro e envie itens à reciclagem."
        actions={<ButtonLink href="/painel/laboratorio/triagem/" variant="outline-dark">Fila de triagem</ButtonLink>}
      >
        <div className="-mx-1 mt-8 flex gap-1 overflow-x-auto sm:gap-2" role="tablist" aria-label="Filtrar por status">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => {
                setFilter(f.value);
                setSelectedId(null);
              }}
              className={cn(
                "shrink-0 border-b-2 px-2 py-3 text-sm transition-colors",
                filter === f.value ? "border-lime text-bone" : "border-transparent text-mist hover:text-bone",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </PageHero>

      <div className="container-page py-8">
        {listError && (
          <Notice tone="error" role="alert" className="mb-6">
            {listError}
          </Notice>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
          <section aria-label="Itens" className="min-w-0">
            {items === null ? (
              <Loading>Carregando itens...</Loading>
            ) : items.length === 0 ? (
              <EmptyState title="Nada por aqui">Nenhum item com este status.</EmptyState>
            ) : (
              <>
                <p className="data-label mb-3">{items.length === 1 ? "1 item" : `${items.length} itens`}</p>
                <ul className="space-y-2 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto lg:pr-1">
                  {items.map((item) => {
                    const selected = selectedId === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => select(item.id)}
                          aria-current={selected}
                          className={cn(
                            "group relative flex w-full items-center gap-3 border border-l-4 bg-white p-3 text-left text-sm transition-colors",
                            selected ? "border-ink border-l-lime bg-paper-2" : "border-line hover:border-ink/40",
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">
                              #{item.id} · {item.category_name}
                            </span>
                            <span className="mt-1 line-clamp-1 block wrap-anywhere text-slate">{item.description}</span>
                          </span>
                          <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                            <ConditionBadge level={item.condition_level} />
                            <StatusPill status={item.status_label} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          <section ref={detailRef} aria-label="Detalhe do item" className="min-w-0 scroll-mt-4">
            {selectedId === null ? (
              <EmptyState title="Selecione um item" className="lg:sticky lg:top-24">
                Selecione um item para ver os detalhes.
              </EmptyState>
            ) : (
              <ItemPanel key={selectedId} itemId={selectedId} onChanged={loadItems} />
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
  const [note, setNote] = useState("");
  const [wipeNotes, setWipeNotes] = useState("");

  useEffect(() => {
    apiFetch<ItemDetail>(`/api/laboratory/items/${itemId}/`)
      .then(setItem)
      .catch((err) => setError(errorMessage(err)));
  }, [itemId]);

  async function run(action: string, body: Record<string, string>, clear: () => void) {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<ItemDetail>(
        `/api/laboratory/items/${itemId}/${action}/`,
        { method: "POST", body },
      );
      setItem(updated);
      clear();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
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
    <article className="card-white lg:sticky lg:top-24">
      <header className="border-b border-line p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="section-title wrap-anywhere">
            #{item.id} · {item.category_name}
          </h2>
          <StatusPill status={item.status_label} />
        </div>
        <p className="mt-2 font-mono text-xs text-slate">
          Nível {item.condition_level} · {item.status_label} · Doação #{item.donation}
        </p>
        <p className="mt-3 whitespace-pre-line wrap-anywhere leading-relaxed">{item.description}</p>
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

        {needsWipe && (
          <form
            className="space-y-3 border border-amber-300 bg-amber-50/60 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              run("data-wipe", { notes: wipeNotes }, () => setWipeNotes(""));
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
              Registrar apagamento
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
                  <span className="absolute -left-[21px] top-1.5 size-2 bg-lime-dark" aria-hidden="true" />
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
