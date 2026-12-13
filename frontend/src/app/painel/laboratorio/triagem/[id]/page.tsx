"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LaboratoryHeading } from "@/components/laboratory";
import { ItemCard, NewItemForm, PhotoLinks, ReportForm, TaskFeedback, type Feedback, type Runner } from "@/components/laboratory/triage-fields";
import { Button, Loading, Notice, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import { errorMessage, type Category, type TriageDonation } from "@/lib/triage";

function TriageDetail({ id }: { id: string }) {
  const [donation, setDonation] = useState<TriageDonation | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const submitting = useRef(false);
  const base = `/api/laboratory/donations/${encodeURIComponent(id)}/`;

  useEffect(() => {
    let active = true;
    Promise.all([apiFetch<TriageDonation>(base), apiFetch<Category[]>("/api/laboratory/categories/")])
      .then(([detail, list]) => {
        if (!active) return;
        setDonation(detail);
        setCategories(list);
      })
      .catch((reason) => {
        if (!active) return;
        setLoadError(reason instanceof ApiError && reason.status === 404 ? "Doação não encontrada." : errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [base, loadAttempt]);

  const run: Runner = async (request, success, target = "transition") => {
    if (submitting.current) return false;
    submitting.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await request();
      if ("technical_report" in result) {
        setDonation(result);
      } else {
        setDonation((current) => current && {
          ...current,
          items: current.items.map((item) => item.id === result.id ? result : item),
        });
      }
      setFeedback({ kind: "success", text: success, target });
      return true;
    } catch (reason) {
      setFeedback({ kind: "error", text: errorMessage(reason), target });
      return false;
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  async function complete() {
    setConfirming(false);
    if (!donation || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await apiFetch<TriageDonation>(`${base}complete/`, { method: "POST" });
      setDonation(result);
      setFeedback({ kind: "success", text: `Triagem concluída. ${result.credited_points ?? 0} pontos creditados ao doador.`, target: "transition" });
    } catch (reason) {
      setFeedback({ kind: "error", text: errorMessage(reason), target: "transition" });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-12">
        <Notice tone="error" role="alert">{loadError}</Notice>
        <Button variant="outline" className="mt-4" onClick={() => { setLoadError(""); setLoadAttempt((count) => count + 1); }}>Tentar novamente</Button>
      </main>
    );
  }
  if (!donation) {
    return <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-12"><Loading>Carregando doação…</Loading></main>;
  }

  const inTriage = donation.status === "IN_TRIAGE";

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
      <LaboratoryHeading title={`Doação #${donation.id}`} description={donation.category_name}
        back={{ href: "/painel/laboratorio/triagem/", label: "Fila de triagem" }} action={<StatusPill status={donation.status_label} />} />

      <section aria-labelledby="triage-next" className="mb-5 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-white p-4 sm:p-5">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="triage-next" className="text-lg font-semibold">Próxima etapa</h2>
          <p className="mt-1 text-sm text-slate">
            {donation.status === "REGISTERED" && "Registre a entrega física do equipamento. O recebimento encerra a opção de cancelamento para o doador."}
            {donation.status === "RECEIVED" && "O equipamento foi recebido. Inicie a classificação e o laudo."}
            {inTriage && (donation.technical_report ? "Revise o laudo e os destinos dos itens antes de concluir." : "Salve o laudo técnico para habilitar a conclusão.")}
            {!["REGISTERED", "RECEIVED", "IN_TRIAGE"].includes(donation.status) && "Nenhuma ação pendente."}
          </p>
        </div>
        {donation.status === "REGISTERED" && (
          <Button disabled={busy} onClick={() => run(() => apiFetch<TriageDonation>(`${base}receive/`, { method: "POST" }), "Recebimento registrado.")}>
            Registrar recebimento
          </Button>
        )}
        {donation.status === "RECEIVED" && (
          <Button disabled={busy} onClick={() => run(() => apiFetch<TriageDonation>(`${base}start-triage/`, { method: "POST" }), "Triagem iniciada.")}>
            Iniciar triagem
          </Button>
        )}
        {inTriage && <Button disabled={busy || !donation.technical_report} onClick={() => setConfirming(true)}>Concluir triagem</Button>}
        <TaskFeedback feedback={feedback} target="transition" className="w-full" />
      </section>

      {inTriage && (
        <nav aria-label="Seções da triagem" className="mb-5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-lime-dark">
          <a href="#intake" className="py-1.5 underline-offset-4 hover:underline">Dados da doação</a>
          <a href="#technical-report" className="py-1.5 underline-offset-4 hover:underline">Laudo técnico</a>
          <a href="#triage-items" className="py-1.5 underline-offset-4 hover:underline">Itens e destinos</a>
          <a href="#triage-history" className="py-1.5 underline-offset-4 hover:underline">Histórico</a>
        </nav>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
        <div className="min-w-0 space-y-6">
          <section id="intake" className="card-white p-5 sm:p-6">
            <h2 className="text-xl font-semibold tracking-tight">Dados da doação</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><dt className="font-mono text-xs text-slate">Doador</dt><dd className="wrap-anywhere">{donation.donor_name}</dd></div>
              <div><dt className="font-mono text-xs text-slate">Categoria</dt><dd>{donation.category_name}</dd></div>
              <div className="sm:col-span-2"><dt className="font-mono text-xs text-slate">Descrição</dt><dd className="whitespace-pre-wrap wrap-anywhere">{donation.description}</dd></div>
              <div className="sm:col-span-2"><dt className="font-mono text-xs text-slate">Defeito relatado</dt><dd className="whitespace-pre-wrap wrap-anywhere">{donation.reported_defect}</dd></div>
              {donation.declared_condition && (
                <div className="sm:col-span-2">
                  <dt className="font-mono text-xs text-slate">Condição relatada pelo doador</dt>
                  <dd className="wrap-anywhere">{donation.declared_condition}</dd>
                </div>
              )}
            </dl>
            <h3 className="mt-6 font-mono text-xs text-slate">Fotos enviadas pelo doador</h3>
            <PhotoLinks photos={donation.photos} label="Foto" />
          </section>

          {(inTriage || donation.technical_report) && (
            <section id="technical-report" className="card-white p-5 sm:p-6">
              <h2 className="text-xl font-semibold tracking-tight">Laudo técnico</h2>
              {inTriage ? (
                <ReportForm donation={donation} run={run} busy={busy} feedback={feedback} />
              ) : donation.technical_report && (
                <div className="mt-4 space-y-3">
                  <p className="whitespace-pre-wrap wrap-anywhere">{donation.technical_report.description}</p>
                  {donation.technical_report.recycled_parts_notes && (
                    <p className="text-sm text-slate">Partes recicladas: {donation.technical_report.recycled_parts_notes}</p>
                  )}
                  <p className="font-mono text-xs text-slate">Por {donation.technical_report.technician_name}</p>
                </div>
              )}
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

          {(inTriage || donation.items.length > 0) && (
            <section id="triage-items" className="card-white p-5 sm:p-6">
              <h2 className="text-xl font-semibold tracking-tight">Itens e destinos</h2>
              {donation.items.length ? (
                <ul className="mt-5 space-y-3">
                  {donation.items.map((item) => (
                    <ItemCard key={`${item.id}-${item.condition_level}-${item.data_wiped_at}`} donation={donation}
                      item={item} editable={inTriage && item.status === "IDENTIFIED"} run={run} busy={busy} feedback={feedback} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate">Nenhum item registrado.</p>
              )}
              {inTriage && <NewItemForm donation={donation} categories={categories} run={run} busy={busy} feedback={feedback} />}
            </section>
          )}
        </div>

        <aside className="min-w-0">
          <section id="triage-history" className="card-white p-5 sm:p-6">
            <h2 className="text-xl font-semibold tracking-tight">Linha do tempo</h2>
            <ol className="mt-5 space-y-5 border-l border-line pl-5">
              {donation.status_history.map((entry) => (
                <li key={entry.id} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:rounded-full before:bg-lime-dark">
                  <p className="font-medium">{entry.status_label}</p>
                  <p className="font-mono text-xs text-slate">
                    {formatDonationDate(entry.created_at, true)}{entry.changed_by_name && ` · ${entry.changed_by_name}`}
                  </p>
                  {entry.note && <p className="mt-1 text-sm text-slate">{entry.note}</p>}
                </li>
              ))}
            </ol>
            <p className="mt-5 border-t border-line pt-4 text-xs text-slate">Estimativa no cadastro: {donation.estimated_points.toLocaleString("pt-BR")} pontos</p>
          </section>
        </aside>
      </div>
      <ConfirmDialog open={confirming} title="Concluir a triagem?" confirmLabel="Confirmar conclusão"
        description="Itens A e B seguem para o estoque, C para reparo e D para reciclagem. A conclusão credita os pontos ao doador e encerra a edição da triagem. Sem itens aproveitados, a doação termina como reciclada."
        onCancel={() => setConfirming(false)} onConfirm={() => void complete()} />
    </main>
  );
}

export default function TriageDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <TriageDetail key={id} id={id} />;
}
