"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { TechnicianOnly } from "@/components/technician-only";
import { Button, Loading, Notice, PageTitle, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import {
  LEVELS,
  destinationFor,
  errorMessage,
  formatMoney,
  type Category,
  type Level,
  type Photo,
  type TriageDonation,
  type TriageItem,
} from "@/lib/triage";

type Feedback = { kind: "error" | "success"; text: string } | null;

function PhotoLinks({ photos, label }: { photos: Photo[]; label: string }) {
  if (!photos.length) return <p className="mt-3 text-sm text-slate">Nenhuma foto.</p>;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <a href={photo.url} download className="inline-flex min-h-10 items-center border border-line bg-paper-2 px-3 text-sm hover:border-ink">
            {label} {index + 1} <span aria-hidden="true" className="ml-2 text-slate">↓</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function ReportForm({ donation, run }: { donation: TriageDonation; run: Runner }) {
  const report = donation.technical_report;
  const [description, setDescription] = useState(report?.description ?? "");
  const [parts, setParts] = useState(report?.recycled_parts_notes ?? "");

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(
      () => apiFetch(`/api/laboratory/donations/${donation.id}/report/`, {
        method: "PUT",
        body: { description, recycled_parts_notes: parts },
      }),
      "Laudo salvo.",
    );
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <div>
        <label htmlFor="report-description" className="label">Laudo técnico do equipamento</label>
        <textarea id="report-description" className="input min-h-32" required maxLength={5000}
          value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div>
        <label htmlFor="report-parts" className="label">Partes enviadas à reciclagem (opcional)</label>
        <textarea id="report-parts" className="input min-h-20" maxLength={5000}
          placeholder="Ex.: gabinete, cabos e placa-mãe sem conserto."
          value={parts} onChange={(e) => setParts(e.target.value)} />
      </div>
      <Button type="submit" variant="dark">{report ? "Atualizar laudo" : "Salvar laudo"}</Button>
    </form>
  );
}

function LevelSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: Level) => void }) {
  return (
    <select id={id} className="input" required value={value} onChange={(e) => onChange(e.target.value as Level)}>
      <option value="" disabled>Selecione o nível</option>
      {LEVELS.map((level) => (
        <option key={level.value} value={level.value}>{level.label} → {level.destination}</option>
      ))}
    </select>
  );
}

function NewItemForm({ donation, categories, run }: { donation: TriageDonation; categories: Category[]; run: Runner }) {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [level, setLevel] = useState<Level | "">("");
  const [wipeNotes, setWipeNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [formKey, setFormKey] = useState(0);
  const selected = categories.find((c) => String(c.id) === category);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const data = new FormData();
    data.append("category", category);
    data.append("description", description);
    data.append("condition_level", level);
    if (wipeNotes) data.append("data_wipe_notes", wipeNotes);
    for (const file of files) data.append("photos", file);
    const ok = await run(
      () => apiFetch(`/api/laboratory/donations/${donation.id}/items/`, { method: "POST", body: data }),
      "Item registrado.",
    );
    if (ok) {
      setCategory(""); setDescription(""); setLevel(""); setWipeNotes(""); setFiles([]);
      setFormKey((n) => n + 1);
    }
  }

  return (
    <form key={formKey} onSubmit={submit} className="mt-5 grid gap-4 border border-dashed border-line p-4 sm:grid-cols-2">
      <h3 className="font-medium sm:col-span-2">Registrar item aproveitável</h3>
      <div>
        <label htmlFor="item-category" className="label">Categoria</label>
        <select id="item-category" className="input" required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Selecione</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="item-level" className="label">Nível de conservação</label>
        <LevelSelect id="item-level" value={level} onChange={setLevel} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="item-description" className="label">Descrição</label>
        <textarea id="item-description" className="input min-h-20" required maxLength={2000}
          value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="item-photos" className="label">Fotos (1 a 5; JPG, PNG ou WebP até 5 MiB)</label>
        <input id="item-photos" type="file" required multiple accept=".jpg,.jpeg,.png,.webp"
          className="block w-full text-sm" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      </div>
      {selected?.requires_data_wipe && (
        <div className="sm:col-span-2">
          <label htmlFor="item-wipe" className="label">Apagamento seguro de dados (RN13)</label>
          <input id="item-wipe" className="input" maxLength={255} placeholder="Método usado, se já realizado"
            value={wipeNotes} onChange={(e) => setWipeNotes(e.target.value)} />
          <p className="mt-1 text-xs text-slate">Obrigatório antes de concluir a triagem se o item for nível D.</p>
        </div>
      )}
      <div className="sm:col-span-2">
        <Button type="submit">Adicionar item</Button>
      </div>
    </form>
  );
}

function ItemCard({ donation, item, editable, run }: { donation: TriageDonation; item: TriageItem; editable: boolean; run: Runner }) {
  const [editing, setEditing] = useState(false);
  const [level, setLevel] = useState<Level>(item.condition_level);
  const [description, setDescription] = useState(item.description);
  const [wipeNotes, setWipeNotes] = useState("");
  const needsWipe = item.requires_data_wipe && !item.data_wiped_at;

  async function save(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, string> = { condition_level: level, description };
    if (wipeNotes) body.data_wipe_notes = wipeNotes;
    const ok = await run(
      () => apiFetch(`/api/laboratory/donations/${donation.id}/items/${item.id}/`, { method: "PATCH", body }),
      "Item atualizado.",
    );
    if (ok) setEditing(false);
  }

  async function remove() {
    const ok = window.confirm(
      `Remover o item #${item.id} (${item.category_name})? Ele e as fotos serão apagados. Use quando o item foi registrado por engano.`,
    );
    if (!ok) return;
    await run(
      () => apiFetch(`/api/laboratory/donations/${donation.id}/items/${item.id}/`, { method: "DELETE" }),
      `Item #${item.id} removido.`,
    );
  }

  return (
    <li className="border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">#{item.id} · {item.category_name}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm wrap-anywhere">{item.description}</p>
        </div>
        <StatusPill status={item.status_label} />
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="font-mono text-xs text-slate">Nível</dt><dd>{item.condition_level_label}</dd></div>
        <div><dt className="font-mono text-xs text-slate">Destino</dt><dd>{item.status === "IDENTIFIED" ? destinationFor(item.condition_level) : item.status_label}</dd></div>
        <div><dt className="font-mono text-xs text-slate">Preço sugerido</dt><dd>{formatMoney(item.suggested_price)}</dd></div>
        {item.requires_data_wipe && (
          <div className="sm:col-span-3">
            <dt className="font-mono text-xs text-slate">Apagamento de dados</dt>
            <dd className={needsWipe ? "text-red-800" : undefined}>
              {item.data_wiped_at ? `${formatDonationDate(item.data_wiped_at, true)} · ${item.data_wipe_notes}` : "Não registrado"}
            </dd>
          </div>
        )}
      </dl>
      <PhotoLinks photos={item.photos} label="Foto" />

      {editable && !editing && (
        <div className="mt-3 flex flex-wrap gap-x-5">
          <Button variant="ghost" size="sm" className="px-0 underline" onClick={() => setEditing(true)}>Corrigir item</Button>
          <Button variant="ghost" size="sm" className="px-0 text-red-800 underline" onClick={remove}>Remover item</Button>
        </div>
      )}
      {editable && editing && (
        <form onSubmit={save} className="mt-4 space-y-3 border-t border-line pt-4">
          <div>
            <label htmlFor={`level-${item.id}`} className="label">Nível de conservação</label>
            <LevelSelect id={`level-${item.id}`} value={level} onChange={setLevel} />
          </div>
          <div>
            <label htmlFor={`desc-${item.id}`} className="label">Descrição</label>
            <textarea id={`desc-${item.id}`} className="input min-h-20" required maxLength={2000}
              value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {needsWipe && (
            <div>
              <label htmlFor={`wipe-${item.id}`} className="label">Apagamento seguro de dados</label>
              <input id={`wipe-${item.id}`} className="input" maxLength={255} placeholder="Método usado"
                value={wipeNotes} onChange={(e) => setWipeNotes(e.target.value)} />
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="dark" size="sm">Salvar</Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
          </div>
        </form>
      )}
    </li>
  );
}

type Runner = (request: () => Promise<unknown>, success: string) => Promise<boolean>;

function TriageDetail({ id }: { id: string }) {
  const [donation, setDonation] = useState<TriageDonation | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  // Resultado declarado pelo técnico: sem itens, a doação termina como Reciclada.
  const [noItems, setNoItems] = useState(false);
  const base = `/api/laboratory/donations/${encodeURIComponent(id)}/`;

  async function reload() {
    setDonation(await apiFetch<TriageDonation>(base));
  }

  useEffect(() => {
    let active = true;
    Promise.all([apiFetch<TriageDonation>(base), apiFetch<Category[]>("/api/laboratory/categories/")])
      .then(([detail, list]) => {
        if (!active) return;
        setDonation(detail);
        setCategories(list);
        setNoItems(detail.items.length === 0 && Boolean(detail.technical_report?.recycled_parts_notes.trim()));
      })
      .catch((reason) => {
        if (!active) return;
        setLoadError(reason instanceof ApiError && reason.status === 404 ? "Doação não encontrada." : errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [base]);

  const run: Runner = async (request, success) => {
    setBusy(true);
    setFeedback(null);
    try {
      await request();
      await reload();
      setFeedback({ kind: "success", text: success });
      return true;
    } catch (reason) {
      setFeedback({ kind: "error", text: errorMessage(reason) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  async function complete() {
    if (!donation) return;
    const ok = window.confirm(
      "Concluir a triagem? Os itens seguem para o destino do nível, os pontos são creditados ao doador e nada mais poderá ser alterado.",
    );
    if (!ok) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await apiFetch<TriageDonation>(`${base}complete/`, { method: "POST" });
      setDonation(result);
      setFeedback({ kind: "success", text: `Triagem concluída. ${result.credited_points ?? 0} pontos creditados ao doador.` });
    } catch (reason) {
      setFeedback({ kind: "error", text: errorMessage(reason) });
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return <main className="container-page flex-1 py-12"><Notice tone="error" role="alert">{loadError}</Notice></main>;
  }
  if (!donation) {
    return <main className="container-page flex-1 py-12"><Loading>Carregando doação…</Loading></main>;
  }

  const inTriage = donation.status === "IN_TRIAGE";
  const declaredNoItems = inTriage && noItems && donation.items.length === 0;
  const missingParts = declaredNoItems && !donation.technical_report?.recycled_parts_notes.trim();

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page py-8 sm:py-10">
          <Link href="/painel/laboratorio/triagem/" className="font-mono text-xs text-mist underline underline-offset-4 hover:text-bone">
            ← Fila de triagem
          </Link>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <PageTitle eyebrow="Laboratório" title={`Doação #${donation.id}`} dark />
            <StatusPill status={donation.status_label} />
          </div>
        </div>
      </section>

      <div className="container-page grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0 space-y-6">
          {feedback && (
            <p role={feedback.kind === "error" ? "alert" : "status"}
              className={feedback.kind === "error" ? "border border-red-300 bg-red-50 p-4 text-red-800" : "border border-lime bg-lime-soft p-4 text-lime-dark"}>
              {feedback.text}
            </p>
          )}

          <section className="card-white p-5 sm:p-7">
            <h2 className="display text-3xl">Dados do doador</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><dt className="font-mono text-xs text-slate">Doador</dt><dd className="wrap-anywhere">{donation.donor_name}</dd></div>
              <div><dt className="font-mono text-xs text-slate">Categoria</dt><dd>{donation.category_name}</dd></div>
              <div className="sm:col-span-2"><dt className="font-mono text-xs text-slate">Descrição</dt><dd className="whitespace-pre-wrap wrap-anywhere">{donation.description}</dd></div>
              <div className="sm:col-span-2"><dt className="font-mono text-xs text-slate">Defeito relatado</dt><dd className="whitespace-pre-wrap wrap-anywhere">{donation.reported_defect}</dd></div>
              {donation.declared_condition && (
                <div className="sm:col-span-2">
                  <dt className="font-mono text-xs text-slate">Condição declarada (apenas informativa, RN05)</dt>
                  <dd className="wrap-anywhere">{donation.declared_condition}</dd>
                </div>
              )}
            </dl>
            <h3 className="mt-6 font-mono text-xs text-slate">Fotos enviadas pelo doador</h3>
            <PhotoLinks photos={donation.photos} label="Foto" />
          </section>

          {(inTriage || donation.technical_report || donation.items.length > 0) && (
            <section className="card-white p-5 sm:p-7">
              <h2 className="display text-3xl">Laudo técnico</h2>
              {inTriage ? (
                <ReportForm key={donation.technical_report?.description ?? "novo"} donation={donation} run={run} />
              ) : donation.technical_report && (
                <div className="mt-4 space-y-3">
                  <p className="whitespace-pre-wrap wrap-anywhere">{donation.technical_report.description}</p>
                  {donation.technical_report.recycled_parts_notes && (
                    <p className="text-sm text-slate">Partes recicladas: {donation.technical_report.recycled_parts_notes}</p>
                  )}
                  <p className="font-mono text-xs text-slate">Por {donation.technical_report.technician_name}</p>
                </div>
              )}

              {/* A classe (nível A–D) de cada item é declarada aqui, no laudo (UC02). */}
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="display text-2xl">Itens aproveitáveis e classe</h3>
                {inTriage && (
                  <fieldset className="mt-3">
                    <legend className="text-sm text-slate">Resultado da triagem</legend>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="radio" name="triage-outcome" checked={!declaredNoItems} onChange={() => setNoItems(false)} />
                        Há itens aproveitáveis
                      </label>
                      <label className={`flex min-h-11 items-center gap-2 ${donation.items.length ? "text-slate" : ""}`}>
                        <input type="radio" name="triage-outcome" checked={declaredNoItems}
                          disabled={donation.items.length > 0} onChange={() => setNoItems(true)} />
                        Nenhum item aproveitável
                      </label>
                    </div>
                    {donation.items.length > 0 && (
                      <p className="text-xs text-slate">Para declarar que nada se aproveita, remova os itens registrados.</p>
                    )}
                  </fieldset>
                )}
                {donation.items.length ? (
                  <ul className="mt-4 space-y-3">
                    {donation.items.map((item) => (
                      <ItemCard key={`${item.id}-${item.condition_level}-${item.data_wiped_at}`} donation={donation}
                        item={item} editable={inTriage && item.status === "IDENTIFIED"} run={run} />
                    ))}
                  </ul>
                ) : (
                  !declaredNoItems && <p className="mt-3 text-sm text-slate">Nenhum item registrado.</p>
                )}
                {declaredNoItems ? (
                  <Notice tone="info" className="mt-4" title="A doação será concluída como Reciclada">
                    Descreva acima, em &quot;Partes enviadas à reciclagem&quot;, o que foi descartado, e salve o laudo.
                    O doador recebe só os pontos base, porque nenhum item tem preço sugerido.
                  </Notice>
                ) : (
                  inTriage && <NewItemForm donation={donation} categories={categories} run={run} />
                )}
              </div>

              {donation.items.some((item) => item.requires_data_wipe && item.data_wiped_at) && (
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="font-mono text-xs text-slate">Evidências de apagamento seguro</h3>
                  <ul className="mt-2 space-y-2 text-sm">
                    {donation.items.filter((item) => item.requires_data_wipe && item.data_wiped_at).map((item) => (
                      <li key={item.id}>
                        Item #{item.id} · {item.category_name} · {formatDonationDate(item.data_wiped_at!, true)} · {item.data_wipe_notes}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="min-w-0 space-y-6">
          <section className="bg-ink p-5 text-bone sm:p-6">
            <h2 className="font-mono text-xs text-mist">Próxima etapa</h2>
            {donation.status === "REGISTERED" && (
              <>
                <p className="mt-3 text-sm">Registre quando o equipamento chegar ao laboratório. A partir daí a doação não pode mais ser cancelada.</p>
                <Button className="mt-4 w-full" disabled={busy}
                  onClick={() => run(() => apiFetch(`${base}receive/`, { method: "POST" }), "Recebimento registrado.")}>
                  Registrar recebimento
                </Button>
              </>
            )}
            {donation.status === "RECEIVED" && (
              <Button className="mt-4 w-full" disabled={busy}
                onClick={() => run(() => apiFetch(`${base}start-triage/`, { method: "POST" }), "Triagem iniciada.")}>
                Iniciar triagem
              </Button>
            )}
            {inTriage && (
              <>
                <p className="mt-3 text-sm">
                  {declaredNoItems
                    ? "Nenhum item aproveitável: ao concluir, a doação termina como Reciclada e as partes descritas no laudo ficam registradas."
                    : "Ao concluir, itens A e B vão para o estoque, C para reparo e D para reciclagem. Sem itens aproveitados, a doação termina como Reciclada."}
                </p>
                <Button className="mt-4 w-full" disabled={busy || !donation.technical_report || missingParts} onClick={complete}>
                  {declaredNoItems ? "Concluir triagem como Reciclada" : "Concluir triagem"}
                </Button>
                {!donation.technical_report && <p className="mt-2 text-xs text-mist">Salve o laudo para concluir.</p>}
                {donation.technical_report && missingParts && (
                  <p className="mt-2 text-xs text-mist">Preencha no laudo as partes enviadas à reciclagem para concluir.</p>
                )}
              </>
            )}
            {!["REGISTERED", "RECEIVED", "IN_TRIAGE"].includes(donation.status) && (
              <p className="mt-3 text-sm">Nenhuma ação pendente. Doação {donation.status_label.toLowerCase()}.</p>
            )}
            <p className="mt-5 font-mono text-xs text-mist">Estimativa no cadastro: {donation.estimated_points.toLocaleString("pt-BR")} pontos</p>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="display text-3xl">Linha do tempo</h2>
            <ol className="mt-5 space-y-5 border-l border-line pl-5">
              {donation.status_history.map((entry) => (
                <li key={entry.id} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:bg-lime-dark">
                  <p className="font-medium">{entry.status_label}</p>
                  <p className="font-mono text-xs text-slate">
                    {formatDonationDate(entry.created_at, true)}{entry.changed_by_name && ` · ${entry.changed_by_name}`}
                  </p>
                  {entry.note && <p className="mt-1 text-sm text-slate">{entry.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </main>
  );
}

export default function TriageDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <TechnicianOnly>
      <TriageDetail key={id} id={id} />
    </TechnicianOnly>
  );
}
