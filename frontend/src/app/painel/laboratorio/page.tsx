"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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

const inputClass =
  "mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm";
const buttonClass =
  "rounded-md border border-line px-3 py-2 text-sm font-medium disabled:opacity-60";

export default function LaboratorioPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState("IN_REPAIR");
  const [items, setItems] = useState<Item[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [listError, setListError] = useState<string | null>(null);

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
      <main className="px-4 py-12">
        <p>Carregando...</p>
      </main>
    );
  }

  return (
    <main className="container-page flex-1 py-10">
      <Link href="/painel/" className="text-sm underline">
        ← Voltar ao painel
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">Laboratório</h1>
      <p className="mt-1 text-sm text-slate">
        Acompanhe reparos, registre apagamento seguro e envie itens à reciclagem.
      </p>

      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por status">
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
            className={`rounded-full border border-line px-3 py-1 text-sm ${
              filter === f.value ? "bg-ink text-bone" : ""
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {listError && (
        <p role="alert" className="mt-4 text-sm text-red-600">
          {listError}
        </p>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-label="Itens">
          {items === null ? (
            <p className="text-sm">Carregando itens...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate">Nenhum item com este status.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    aria-current={selectedId === item.id}
                    className={`w-full rounded-md border px-3 py-2 text-left text-sm ${
                      selectedId === item.id
                        ? "border-ink"
                        : "border-line"
                    }`}
                  >
                    <span className="font-medium">
                      #{item.id} · {item.category_name}
                    </span>
                    <span className="block text-slate">
                      Nível {item.condition_level} · {item.status_label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Detalhe do item">
          {selectedId === null ? (
            <p className="text-sm text-slate">Selecione um item para ver os detalhes.</p>
          ) : (
            <ItemPanel key={selectedId} itemId={selectedId} onChanged={loadItems} />
          )}
        </section>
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
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    ) : (
      <p className="text-sm">Carregando...</p>
    );
  }

  const inRepair = item.status === "IN_REPAIR";
  const canRecycle = item.status === "IDENTIFIED" && item.condition_level === "D";
  const needsWipe =
    item.requires_data_wipe && !item.data_wiped_at && WIPE_STATUSES.includes(item.status);
  const clearNote = () => setNote((current) => current === note ? "" : current);

  return (
    <div className="space-y-5 rounded-md border border-line p-4">
      <div>
        <h2 className="text-lg font-semibold">
          #{item.id} · {item.category_name}
        </h2>
        <p className="text-sm text-slate">
          Nível {item.condition_level} · {item.status_label} · Doação #{item.donation}
        </p>
        <p className="mt-2 text-sm">{item.description}</p>
      </div>

      {item.requires_data_wipe && (
        <p className="text-sm">
          <strong>Apagamento seguro:</strong>{" "}
          {item.data_wiped_at
            ? `registrado em ${formatDate(item.data_wiped_at)} (${item.data_wipe_notes})`
            : "pendente"}
        </p>
      )}

      {item.recycling_record && (
        <p className="text-sm">
          <strong>Reciclagem:</strong> enviado em {formatDate(item.recycling_record.recycled_at)} por{" "}
          {item.recycling_record.technician_name}. {item.recycling_record.description}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {needsWipe && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run("data-wipe", { notes: wipeNotes }, () => setWipeNotes(""));
          }}
        >
          <label htmlFor="wipe" className="block text-sm font-medium">
            Procedimento de apagamento seguro
          </label>
          <input
            id="wipe"
            required
            maxLength={255}
            value={wipeNotes}
            onChange={(e) => setWipeNotes(e.target.value)}
            placeholder="Ex.: sobrescrita em 3 passagens"
            className={inputClass}
          />
          <button type="submit" disabled={busy} className={buttonClass}>
            Registrar apagamento
          </button>
        </form>
      )}

      {(inRepair || canRecycle) && (
        <div className="space-y-2">
          <label htmlFor="note" className="block text-sm font-medium">
            {inRepair ? "Observação do reparo" : "Observação da reciclagem"}
          </label>
          <textarea
            id="note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
          <div className="flex flex-wrap gap-2">
            {inRepair && (
              <>
                <button
                  type="button"
                  disabled={busy || !note.trim()}
                  onClick={() => run("repair-updates", { note }, clearNote)}
                  className={buttonClass}
                >
                  Registrar andamento
                </button>
                <button
                  type="button"
                  disabled={busy || !note.trim()}
                  onClick={() => run("complete-repair", { note }, clearNote)}
                  className={buttonClass}
                >
                  Reparo concluído
                </button>
                <button
                  type="button"
                  disabled={busy || !note.trim()}
                  onClick={() => run("unviable-repair", { note }, clearNote)}
                  className={buttonClass}
                >
                  Reparo inviável
                </button>
              </>
            )}
            {canRecycle && (
              <button
                type="button"
                disabled={busy || !note.trim()}
                onClick={() => run("recycle", { description: note }, clearNote)}
                className={buttonClass}
              >
                Enviar à reciclagem
              </button>
            )}
          </div>
        </div>
      )}

      {item.repair_updates.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Andamento do reparo</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {item.repair_updates.map((u) => (
              <li key={u.id}>
                <span className="text-slate">
                  {formatDate(u.created_at)} · {u.technician_name}
                </span>
                <br />
                {u.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-sm font-semibold">Histórico</h3>
        <ul className="mt-2 space-y-1 text-sm text-slate">
          {item.status_history.map((h) => (
            <li key={h.id}>
              {formatDate(h.created_at)} · {h.to_status}
              {h.changed_by_name ? ` · ${h.changed_by_name}` : ""}
              {h.note ? ` — ${h.note}` : ""}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
