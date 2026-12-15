"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, Loading, Notice, StatusPill } from "@/components/ui";
import { formatDateTime, formatMoney, formatNumber, useAdminData, type AdminDonationDetail } from "@/lib/admin";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-xs uppercase tracking-wider text-slate">{label}</dt>
      <dd className="mt-1 whitespace-pre-line wrap-anywhere">{children}</dd>
    </div>
  );
}

export default function GestaoDoacaoPage() {
  const { id } = useParams<{ id: string }>();
  const { data: donation, error, reload } = useAdminData<AdminDonationDetail>(`/api/admin/donations/${encodeURIComponent(id)}/`);

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <Link href="/gestao/doacoes/" className="font-mono text-xs text-slate hover:text-ink">← Doações</Link>
      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!donation && !error && <Loading className="mt-6">Carregando doação…</Loading>}

      {donation && (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-wider text-slate">Doação #{donation.id} · {donation.category_name}</p>
              <h1 className="display mt-1 line-clamp-2 text-4xl sm:text-5xl">{donation.description}</h1>
            </div>
            <StatusPill status={donation.status_label} />
          </div>

          <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <section className="card-white p-5">
                <h2 className="display text-2xl">Equipamento</h2>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Descrição">{donation.description}</Field>
                  <Field label="Defeito relatado">{donation.reported_defect}</Field>
                  <Field label="Condição declarada">{donation.declared_condition || "Não informada"}</Field>
                  <Field label="Pontos estimados no cadastro">{formatNumber(donation.estimated_points)}</Field>
                </dl>
                {donation.photos.length > 0 && (
                  <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {donation.photos.map((photo, index) => (
                      <li key={photo.id}>
                        <a href={photo.url} target="_blank" rel="noreferrer" className="block border border-line">
                          {/* Foto privada servida pela API; o otimizador do Next não tem acesso a ela. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photo.url} alt={`Foto ${index + 1} da doação`} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card-white p-5">
                <h2 className="display text-2xl">Laudo técnico</h2>
                <p className="mt-1 text-sm text-slate">Registrado pela equipe técnica. A administração só consulta (RN15).</p>
                {donation.technical_report ? (
                  <dl className="mt-4 grid gap-4">
                    <Field label={`Laudo de ${donation.technical_report.technician}`}>{donation.technical_report.description}</Field>
                    {donation.technical_report.recycled_parts_notes && (
                      <Field label="Partes enviadas à reciclagem">{donation.technical_report.recycled_parts_notes}</Field>
                    )}
                    <Field label="Situação">
                      {donation.technical_report.completed_at
                        ? `Concluído em ${formatDateTime(donation.technical_report.completed_at)}`
                        : `Aberto em ${formatDateTime(donation.technical_report.created_at)}`}
                    </Field>
                  </dl>
                ) : (
                  <p className="mt-4 text-sm text-slate">Ainda sem laudo.</p>
                )}
                {donation.items.length > 0 && (
                  <ul className="mt-5 divide-y divide-line border-t border-line">
                    {donation.items.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <span className="min-w-0">
                          <span className="font-mono text-xs text-slate">Item #{item.id} · nível {item.condition_level}</span>
                          <span className="block font-medium">{item.name}</span>
                        </span>
                        <span className="flex items-center gap-3">
                          {item.sale_price && <span className="font-mono text-sm">{formatMoney(item.sale_price)}</span>}
                          <StatusPill status={item.status_label} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="border border-ink bg-ink p-5 text-bone">
                <p className="font-mono text-xs uppercase tracking-wider text-mist">Doador</p>
                <p className="display mt-2 text-3xl">{donation.donor.name}</p>
                <p className="font-mono text-xs text-mist wrap-anywhere">{donation.donor.email}</p>
                <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div><dt className="text-xs text-mist">Doações</dt><dd className="display text-2xl text-lime">{donation.donor_summary.donations}</dd></div>
                  <div><dt className="text-xs text-mist">Concluídas</dt><dd className="display text-2xl text-lime">{donation.donor_summary.completed}</dd></div>
                  <div><dt className="text-xs text-mist">Saldo</dt><dd className="display text-2xl text-lime">{formatNumber(donation.donor_summary.balance)}</dd></div>
                </dl>
                <p className="mt-4 text-sm text-mist">
                  {donation.credit
                    ? `Crédito desta doação: ${formatNumber(donation.credit.points)} pontos em ${formatDateTime(donation.credit.created_at)}.`
                    : "Pontos desta doação ainda não creditados."}
                </p>
              </section>

              <section className="card-white p-5">
                <h2 className="display text-2xl">Histórico</h2>
                <ol className="mt-4 space-y-4 border-l border-line pl-5">
                  {donation.status_history.map((entry) => (
                    <li key={entry.id} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:bg-lime-dark">
                      <p className="font-medium">{entry.status_label}</p>
                      <p className="font-mono text-xs text-slate">
                        {formatDateTime(entry.created_at)}{entry.changed_by && ` · ${entry.changed_by}`}
                      </p>
                      {entry.note && <p className="mt-1 text-sm text-slate">{entry.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
