"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, Loading, Notice, PageTitle, StatusPill, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate, type DonationDetail } from "@/lib/donations";

type Result = { donation: DonationDetail } | { error: "not-found" | "load" };

const statusGuidance: Record<string, string> = {
  REGISTERED: "Entregue o equipamento seguindo as orientações abaixo.",
  RECEIVED: "O laboratório recebeu o equipamento. A próxima etapa é a triagem.",
  IN_TRIAGE: "O laboratório está avaliando o equipamento.",
  COMPLETED: "A triagem foi concluída.",
  RECYCLED: "O equipamento foi destinado à reciclagem.",
  CANCELLED: "A doação foi cancelada antes da entrega.",
};

function DonationDetails({ id }: { id: string }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const cancellationStatus = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;

    apiFetch<DonationDetail>(`/api/donations/${encodeURIComponent(id)}/`)
      .then((donation) => {
        if (active) setResult({ donation });
      })
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && [401, 403].includes(reason.status)) {
          router.replace("/login/");
        } else {
          setResult({ error: reason instanceof ApiError && reason.status === 404 ? "not-found" : "load" });
        }
      });

    return () => { active = false; };
  }, [attempt, id, router]);

  const donation = result && "donation" in result ? result.donation : null;

  async function cancelDonation() {
    if (!donation || cancelling) return;
    setConfirming(false);
    setCancelling(true);
    setCancelError("");
    try {
      const updated = await apiFetch<DonationDetail>(
        `/api/donations/${donation.id}/cancel/`,
        { method: "POST" },
      );
      setResult({ donation: updated });
      requestAnimationFrame(() => cancellationStatus.current?.focus());
    } catch (reason) {
      const detail = reason instanceof ApiError ? reason.body?.detail : null;
      setCancelError(typeof detail === "string" ? detail : "Não foi possível cancelar a doação. Tente novamente.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-8 sm:py-12">
      <Link href="/painel/doacoes/" className="link-underline mb-4 inline-flex min-h-8 items-center gap-2 text-sm font-medium text-slate hover:text-ink">
        <span aria-hidden="true">←</span> Minhas doações
      </Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle title={donation ? `Doação #${donation.id}` : "Doação"} size="md" />
        {donation && <StatusPill status={donation.status_label} />}
      </header>

      {!result && <Loading className="mt-6">Carregando doação…</Loading>}
      {result && "error" in result && (
        <div className="mt-6">
          <Notice tone="error" role="alert">
            {result.error === "not-found" ? "Doação não encontrada." : "Não foi possível carregar a doação."}
          </Notice>
          {result.error === "load" && (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setResult(null);
                setAttempt((current) => current + 1);
              }}
            >
              Tentar novamente
            </Button>
          )}
        </div>
      )}

      {donation && (
        <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.52fr)]">
          <div className="min-w-0 space-y-6">
            <section className="overflow-hidden rounded-surface border border-line bg-white" aria-labelledby="donation-progress">
              <div className="border-b border-line bg-lime-soft p-4 sm:p-5">
                <h2 id="donation-progress" ref={cancellationStatus} tabIndex={-1} className="text-xl font-semibold tracking-tight">
                  Acompanhamento da doação
                </h2>
                {statusGuidance[donation.status] && <p className="mt-1 text-sm leading-relaxed">{statusGuidance[donation.status]}</p>}
                {["COMPLETED", "RECYCLED"].includes(donation.status) && (
                  <Link href="/painel/carteira/" className="link-underline mt-3 inline-flex min-h-8 items-center text-sm font-semibold">Conferir pontos na carteira</Link>
                )}
              </div>
              <section className="p-4 sm:p-5" aria-labelledby="donation-timeline">
                <h3 id="donation-timeline" className="font-semibold">Linha do tempo</h3>
                {donation.status_history.length ? (
                  <ol className="mt-4">
                    {[...donation.status_history].reverse().map((entry, index) => (
                      <li
                        key={entry.id}
                        aria-current={index === 0 ? "step" : undefined}
                        className="relative ml-1 border-l border-line pb-4 pl-5 last:border-transparent last:pb-0"
                      >
                        <span aria-hidden="true" className={cn(
                          "absolute -left-[5px] top-[5px] size-2.5 rounded-full ring-4 ring-white",
                          index === 0 ? "bg-lime-dark" : "border border-slate bg-white",
                        )} />
                        <p className="text-sm font-medium">{entry.status_label}</p>
                        <time dateTime={entry.created_at} className="mt-1 block text-xs text-slate">
                          {formatDonationDate(entry.created_at, true)}
                        </time>
                      </li>
                    ))}
                  </ol>
                ) : <p className="mt-2 text-sm text-slate">Nenhuma atualização registrada.</p>}
              </section>
            </section>

            {donation.delivery_instructions && (
              <section className="card-white p-4 sm:p-5" aria-labelledby="donation-delivery">
                <h2 id="donation-delivery" className="text-xl font-semibold tracking-tight">Entrega em João Pessoa</h2>
                <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-slate">{donation.delivery_instructions}</p>
              </section>
            )}

            <section className="card-white p-4 sm:p-5" aria-labelledby="donation-equipment">
              <h2 id="donation-equipment" className="text-xl font-semibold tracking-tight">Equipamento</h2>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-slate">Descrição</dt>
                  <dd className="mt-1 whitespace-pre-wrap wrap-anywhere font-medium">{donation.description}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-slate">Categoria</dt>
                  <dd className="mt-1 wrap-anywhere">{donation.category_name}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-slate">Data do cadastro</dt>
                  <dd className="mt-1"><time dateTime={donation.created_at}>{formatDonationDate(donation.created_at)}</time></dd>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-slate">Defeito relatado</dt>
                  <dd className="mt-1 whitespace-pre-wrap wrap-anywhere">{donation.reported_defect}</dd>
                </div>
                {donation.declared_condition && (
                  <div className="min-w-0 sm:col-span-2">
                    <dt className="text-slate">Condição declarada</dt>
                    <dd className="mt-1 wrap-anywhere">{donation.declared_condition}</dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="text-slate">Aceite do termo</dt>
                  <dd className="mt-1 wrap-anywhere">
                    <time dateTime={donation.terms_accepted_at}>{formatDonationDate(donation.terms_accepted_at, true)}</time>
                    <span className="block text-xs text-slate">Versão {donation.terms_version}</span>
                  </dd>
                </div>
                {donation.received_at && (
                  <div className="min-w-0">
                    <dt className="text-slate">Recebimento físico</dt>
                    <dd className="mt-1"><time dateTime={donation.received_at}>{formatDonationDate(donation.received_at, true)}</time></dd>
                  </div>
                )}
              </dl>
            </section>
          </div>

          <aside className="min-w-0 space-y-6">
            <section className="card-white p-4 sm:p-5" aria-labelledby="donation-estimate">
              <h2 id="donation-estimate" className="text-base font-semibold">Estimativa no cadastro</h2>
              <p className="mt-2 wrap-anywhere text-3xl font-semibold tabular-nums tracking-tight">
                {donation.estimated_points.toLocaleString("pt-BR")} <span className="text-base font-medium text-slate">pontos</span>
              </p>
              <p className="mt-2 text-sm text-slate">Os pontos finais são definidos após a triagem.</p>
            </section>

            <section className="card-white p-4 sm:p-5" aria-labelledby="donation-photos">
              <h2 id="donation-photos" className="text-base font-semibold">Fotos enviadas</h2>
              {donation.photos.length ? (
                <ul className="mt-3 divide-y divide-line">
                  {donation.photos.map((photo, index) => (
                    <li key={photo.id}>
                      <a href={photo.url} download className="link-underline flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
                        Baixar foto {index + 1}
                        <span aria-hidden="true" className="text-slate">↓</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate">Nenhuma foto foi anexada a esta doação.</p>}
            </section>

            {donation.status === "REGISTERED" && (
              <section className="border-t border-line pt-4">
                <p className="text-sm leading-relaxed text-slate">O cancelamento fica disponível até a entrega do equipamento.</p>
                {cancelError && <Notice tone="error" role="alert" className="mt-3">{cancelError}</Notice>}
                <Button variant="danger" size="sm" className="mt-3" disabled={cancelling} onClick={() => setConfirming(true)}>
                  {cancelling ? "Cancelando…" : "Cancelar doação"}
                </Button>
                <ConfirmDialog
                  open={confirming}
                  title="Cancelar esta doação?"
                  description="O cancelamento é definitivo. Você pode cadastrar outra doação quando quiser."
                  cancelLabel="Manter doação"
                  confirmLabel="Confirmar cancelamento"
                  variant="danger"
                  onCancel={() => setConfirming(false)}
                  onConfirm={cancelDonation}
                />
              </section>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}

export default function DonationDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <DonationDetails key={id} id={id} />;
}
