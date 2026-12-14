"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Loading, Notice, PageTitle, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDonationDate, type DonationDetail } from "@/lib/donations";

type Result = { donation: DonationDetail } | { error: "not-found" | "load" };

function DonationDetails({ id }: { id: string }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  useEffect(() => {
    let active = true;

    apiFetch<DonationDetail>(`/api/donations/${encodeURIComponent(id)}/`)
      .then((donation) => {
        if (active) setResult({ donation });
      })
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
          router.replace("/login/");
        } else {
          setResult({ error: reason instanceof ApiError && reason.status === 404 ? "not-found" : "load" });
        }
      });

    return () => {
      active = false;
    };
  }, [attempt, id, router]);

  const donation = result && "donation" in result ? result.donation : null;

  async function cancelDonation() {
    if (!donation) return;
    if (!window.confirm("Cancelar esta doação? Depois de cancelada, ela não poderá ser reativada.")) return;
    setCancelling(true);
    setCancelError("");
    try {
      const updated = await apiFetch<DonationDetail>(
        `/api/donations/${donation.id}/cancel/`,
        { method: "POST" },
      );
      setResult({ donation: updated });
    } catch (reason) {
      const detail = reason instanceof ApiError ? reason.body?.detail : null;
      setCancelError(typeof detail === "string" ? detail : "Não foi possível cancelar a doação. Tente novamente.");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <main className="flex-1 bg-paper">
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page py-8 sm:py-10">
          <Link href="/painel/doacoes/" className="inline-flex min-h-11 items-center font-mono text-xs text-mist underline underline-offset-4 hover:text-bone">
            ← Minhas doações
          </Link>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <PageTitle title={donation ? `Doação #${donation.id}` : "Doação"} dark />
            {donation && <StatusPill status={donation.status_label} />}
          </div>
        </div>
      </section>

      {!result && (
        <Loading className="container-page py-8">Carregando doação…</Loading>
      )}
      {result && "error" in result && (
        <div className="container-page py-8">
          <div className="card-white p-5 sm:p-6">
            <p role="alert">
              {result.error === "not-found" ? "Doação não encontrada." : "Não foi possível carregar a doação."}
            </p>
            {result.error === "load" && (
              <Button
                type="button"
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
        </div>
      )}

      {donation && (
        <div className="container-page grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:py-10">
          <div className="min-w-0 space-y-6">
            <section className="card-white p-5 sm:p-7">
              <h2 className="display text-3xl">Equipamento</h2>
              <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="font-mono text-xs text-slate">Categoria</dt>
                  <dd className="mt-1 [overflow-wrap:anywhere]">{donation.category_name}</dd>
                </div>
                <div>
                  <dt className="font-mono text-xs text-slate">Data do cadastro</dt>
                  <dd className="mt-1"><time dateTime={donation.created_at}>{formatDonationDate(donation.created_at)}</time></dd>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <dt className="font-mono text-xs text-slate">Descrição</dt>
                  <dd className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{donation.description}</dd>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <dt className="font-mono text-xs text-slate">Defeito relatado</dt>
                  <dd className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{donation.reported_defect}</dd>
                </div>
                {donation.declared_condition && (
                  <div className="min-w-0 sm:col-span-2">
                    <dt className="font-mono text-xs text-slate">Condição declarada</dt>
                    <dd className="mt-1 [overflow-wrap:anywhere]">{donation.declared_condition}</dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="font-mono text-xs text-slate">Aceite do termo</dt>
                  <dd className="mt-1 [overflow-wrap:anywhere]">
                    <time dateTime={donation.terms_accepted_at}>{formatDonationDate(donation.terms_accepted_at, true)}</time>
                    <span className="block text-sm text-slate">Versão {donation.terms_version}</span>
                  </dd>
                </div>
                {donation.received_at && (
                  <div>
                    <dt className="font-mono text-xs text-slate">Recebimento físico</dt>
                    <dd className="mt-1"><time dateTime={donation.received_at}>{formatDonationDate(donation.received_at, true)}</time></dd>
                  </div>
                )}
              </dl>
            </section>

            <section className="card-white p-5 sm:p-7">
              <h2 className="display text-3xl">Fotos enviadas</h2>
              {donation.photos.length ? (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {donation.photos.map((photo, index) => (
                    <li key={photo.id}>
                      <a
                        href={photo.url}
                        download
                        className="flex min-h-12 items-center justify-between gap-3 border border-line bg-paper-2 px-4 py-3 text-sm font-medium hover:border-ink"
                      >
                        Baixar foto {index + 1}
                        <span aria-hidden="true" className="text-slate">↓</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate">Nenhuma foto foi anexada a esta doação.</p>
              )}
            </section>
          </div>

          <aside className="min-w-0 space-y-6">
            {donation.delivery_instructions && (
              <section className="card p-5 sm:p-6">
                <h2 className="display text-3xl">Entrega em João Pessoa</h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">
                  {donation.delivery_instructions}
                </p>
              </section>
            )}

            {donation.status === "REGISTERED" && (
              <section className="card p-5 sm:p-6">
                <h2 className="display text-3xl">Desistiu de doar?</h2>
                <p className="mt-3 text-sm leading-relaxed text-slate">
                  Você pode cancelar enquanto o equipamento não for entregue ao laboratório.
                </p>
                {cancelError && <Notice tone="error" role="alert" className="mt-3">{cancelError}</Notice>}
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 w-full"
                  disabled={cancelling}
                  onClick={cancelDonation}
                >
                  {cancelling ? "Cancelando…" : "Cancelar doação"}
                </Button>
              </section>
            )}

            <section className="bg-ink p-5 text-bone sm:p-6">
              <h2 className="font-mono text-xs text-mist">Estimativa no cadastro</h2>
              <p className="mt-3 font-display text-5xl font-bold leading-none text-lime">
                {donation.estimated_points.toLocaleString("pt-BR")} pontos
              </p>
              <p className="mt-3 text-sm text-mist">Os pontos finais são definidos após a triagem.</p>
            </section>

            <section className="card p-5 sm:p-6">
              <h2 className="display text-3xl">Linha do tempo</h2>
              {donation.status_history.length ? (
                <ol className="mt-5 space-y-5 border-l border-line pl-5">
                  {donation.status_history.map((entry) => (
                    <li key={entry.id} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:bg-lime-dark">
                      <p className="font-medium">{entry.status_label}</p>
                      <time dateTime={entry.created_at} className="font-mono text-xs text-slate">
                        {formatDonationDate(entry.created_at, true)}
                      </time>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-3 text-sm text-slate">Nenhuma atualização registrada.</p>
              )}
            </section>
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
