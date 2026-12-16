"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink, Loading, Notice, StatusPill } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { firstError, formatDateTime, formatMoney, useAdminData, type AdminItemDetail } from "@/lib/admin";

const fieldClass = "mt-1 w-full border border-line bg-white px-3 py-2";
const labelClass = "font-mono text-xs uppercase tracking-wider text-slate";

/** Converte "140,50" ou "140.50" para o formato decimal da API. */
function toDecimal(value: string) {
  const text = value.trim();
  return text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
}

type ListingMode = "publish" | "edit";

function ListingForm({ item, mode, onSaved, onCancel }: {
  item: AdminItemDetail;
  mode: ListingMode;
  onSaved: (item: AdminItemDetail) => void;
  onCancel?: () => void;
}) {
  const editing = mode === "edit";
  const suggested = Number(item.suggested_price);
  const current = item.sale_price ? Number(item.sale_price) : suggested;
  const [description, setDescription] = useState(item.public_description || "");
  const [report, setReport] = useState(item.public_report || "");
  const [price, setPrice] = useState(current.toFixed(2).replace(".", ","));
  const [justification, setJustification] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  const priceValue = Number(toDecimal(price));
  const validPrice = Number.isFinite(priceValue) && priceValue > 0;
  const differsFrom = (reference: number) => validPrice && Math.abs(priceValue - reference) >= 0.005;
  // Ao publicar, justifica-se o preço diferente do sugerido. Ao editar, só se o
  // preço mudou para um valor diferente do sugerido (RF21–22).
  const needsJustification = differsFrom(suggested) && (!editing || differsFrom(current));
  const blocked = !editing && item.requires_data_wipe && !item.data_wiped_at;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors({});
    if (needsJustification && !justification.trim()) {
      setErrors({ justification: "Explique por que o preço é diferente do sugerido." });
      return;
    }
    setSending(true);
    try {
      const saved = await apiFetch<AdminItemDetail>(`/api/admin/items/${item.id}/${editing ? "listing" : "publish"}/`, {
        method: "POST",
        body: {
          public_description: description,
          public_report: report,
          sale_price: toDecimal(price),
          justification,
        },
      });
      onSaved(saved);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 400) {
        setErrors({
          public_description: firstError(reason.body, "public_description"),
          public_report: firstError(reason.body, "public_report"),
          sale_price: firstError(reason.body, "sale_price"),
          justification: firstError(reason.body, "justification"),
          detail: firstError(reason.body, "detail"),
        });
      } else {
        setErrors({ detail: editing ? "Não foi possível salvar agora. Tente de novo." : "Não foi possível publicar agora. Tente de novo." });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="card-white space-y-4 p-5" noValidate>
      <div>
        <h2 className="display text-2xl">{editing ? "Editar anúncio" : "Publicar no catálogo"}</h2>
        <p className="mt-1 text-sm text-slate">
          {editing
            ? "As alterações aparecem no catálogo assim que forem salvas e ficam registradas no histórico do item."
            : "O texto aparece para qualquer visitante. Redija uma descrição e um resumo próprios; não copie o laudo interno nem inclua nome, contato ou dados do doador."}
        </p>
      </div>
      {blocked && (
        <Notice tone="warning" title="Falta o apagamento de dados">
          Esta categoria exige que a equipe técnica registre o apagamento seguro dos dados antes da publicação (RN13).
        </Notice>
      )}
      <label className="block">
        <span className={labelClass}>Nome e descrição pública</span>
        <textarea required rows={4} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} className={fieldClass} aria-invalid={Boolean(errors.public_description)} />
        <span className="mt-1 block text-xs text-slate">A primeira linha vira o nome do produto no catálogo.</span>
        {errors.public_description && <span role="alert" className="block text-sm text-red-800">{errors.public_description}</span>}
      </label>
      <label className="block">
        <span className={labelClass}>Resumo técnico público</span>
        <textarea required rows={4} maxLength={5000} value={report} onChange={(event) => setReport(event.target.value)} className={fieldClass} aria-invalid={Boolean(errors.public_report)} />
        {errors.public_report && <span role="alert" className="block text-sm text-red-800">{errors.public_report}</span>}
      </label>
      <label className="block max-w-xs">
        <span className={labelClass}>Preço de venda (sugerido {formatMoney(item.suggested_price)})</span>
        <span className="mt-1 flex items-center border border-line bg-white">
          <span className="px-3 font-mono text-sm text-slate">R$</span>
          <input inputMode="decimal" required value={price} onChange={(event) => setPrice(event.target.value)} className="min-h-11 min-w-0 flex-1 px-1" aria-invalid={Boolean(errors.sale_price)} />
        </span>
        {errors.sale_price && <span role="alert" className="block text-sm text-red-800">{errors.sale_price}</span>}
      </label>
      {needsJustification && (
        <label className="block">
          <span className={labelClass}>Justificativa do preço (obrigatória)</span>
          <textarea rows={2} maxLength={2000} value={justification} onChange={(event) => setJustification(event.target.value)} className={fieldClass} aria-invalid={Boolean(errors.justification)} />
          <span className="mt-1 block text-xs text-slate">Fica no histórico do item.</span>
          {errors.justification && <span role="alert" className="block text-sm text-red-800">{errors.justification}</span>}
        </label>
      )}
      {errors.detail && <Notice tone="error" role="alert">{errors.detail}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={sending || blocked}>
          {editing ? (sending ? "Salvando…" : "Salvar alterações") : (sending ? "Publicando…" : "Publicar no catálogo")}
        </Button>
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>Cancelar</Button>
        ) : (
          <ButtonLink href="/gestao/estoque/?status=IN_STOCK" variant="outline">Cancelar</ButtonLink>
        )}
      </div>
    </form>
  );
}

function UnpublishForm({ item, onSaved, onCancel }: {
  item: AdminItemDetail;
  onSaved: (item: AdminItemDetail) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim()) {
      setError("Informe o motivo da retirada do catálogo.");
      return;
    }
    setError("");
    setSending(true);
    try {
      onSaved(await apiFetch<AdminItemDetail>(`/api/admin/items/${item.id}/unpublish/`, { method: "POST", body: { reason } }));
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 400
          ? firstError(failure.body, "reason") || firstError(failure.body, "detail") || "Não foi possível retirar o item."
          : "Não foi possível retirar o item agora. Tente de novo.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="card-white space-y-4 p-5" noValidate>
      <div>
        <h2 className="display text-2xl">Retirar do catálogo</h2>
        <p className="mt-1 text-sm text-slate">O item sai do catálogo e volta para o estoque. Preço e textos ficam guardados para uma nova publicação.</p>
      </div>
      <label className="block">
        <span className={labelClass}>Motivo (obrigatório)</span>
        <textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass} aria-invalid={Boolean(error)} />
        <span className="mt-1 block text-xs text-slate">Fica no histórico do item.</span>
      </label>
      {error && <Notice tone="error" role="alert">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="danger" disabled={sending}>{sending ? "Retirando…" : "Retirar do catálogo"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}

function ListingSummary({ item, onEdit, onUnpublish }: {
  item: AdminItemDetail;
  onEdit: () => void;
  onUnpublish: () => void;
}) {
  return (
    <section className="card-white p-5">
      <h2 className="display text-2xl">No catálogo</h2>
      {item.public_description ? (
        <dl className="mt-4 space-y-4">
          <div><dt className={labelClass}>Descrição pública</dt><dd className="mt-1 whitespace-pre-line">{item.public_description}</dd></div>
          <div><dt className={labelClass}>Resumo técnico público</dt><dd className="mt-1 whitespace-pre-line">{item.public_report}</dd></div>
          <div><dt className={labelClass}>Preço de venda</dt><dd className="mt-1 font-mono">{item.sale_price ? formatMoney(item.sale_price) : "—"}</dd></div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-slate">Este item ainda não foi publicado. Só itens em estoque podem ser publicados.</p>
      )}
      {item.status === "LISTED" && (
        <div className="mt-5 flex flex-wrap gap-3">
          <Button onClick={onEdit}>Editar anúncio</Button>
          <Button variant="danger" onClick={onUnpublish}>Retirar do catálogo</Button>
        </div>
      )}
      {item.status === "RESERVED" && (
        <Notice tone="info" className="mt-5">
          Item reservado: o preço está fixado no pedido em aberto. Ele volta a ser editável se o pedido for cancelado ou expirar.
        </Notice>
      )}
    </section>
  );
}

const savedMessages: Record<Exclude<Panel, "view">, string> = {
  edit: "Anúncio atualizado no catálogo.",
  unpublish: "Item retirado do catálogo e devolvido ao estoque.",
};

type Panel = "view" | "edit" | "unpublish";

export default function GestaoItemPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useAdminData<AdminItemDetail>(`/api/admin/items/${encodeURIComponent(id)}/`);
  const [updated, setUpdated] = useState<AdminItemDetail | null>(null);
  const [panel, setPanel] = useState<Panel>("view");
  const [saved, setSaved] = useState<{ title: string; item: AdminItemDetail } | null>(null);
  const item = updated ?? data;

  function handleSaved(next: AdminItemDetail, title: string) {
    setUpdated(next);
    setSaved({ title, item: next });
    setPanel("view");
  }

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <Link href="/gestao/estoque/" className="font-mono text-xs text-slate hover:text-ink">← Estoque e publicação</Link>
      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!item && !error && <Loading className="mt-6">Carregando item…</Loading>}

      {item && (
        <>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-wider text-slate">
                Item #{item.id} · {item.category_name} · nível {item.condition_level} ·{" "}
                <Link href={`/gestao/doacoes/${item.donation}/`} className="underline decoration-lime underline-offset-4">doação #{item.donation}</Link>
              </p>
              <h1 className="display mt-1 text-4xl sm:text-5xl">{item.name}</h1>
            </div>
            <StatusPill status={item.status_label} />
          </div>

          {saved && (
            <Notice tone="success" role="status" className="mt-5" title={saved.title}>
              {saved.item.status === "LISTED" ? (
                <>
                  Preço de venda {formatMoney(saved.item.sale_price ?? "0")}.{" "}
                  <Link href={`/catalogo/${saved.item.id}/`} className="underline">Ver no catálogo</Link>
                </>
              ) : (
                "Ele aparece de novo na lista Para publicar."
              )}
            </Notice>
          )}

          <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="space-y-5">
              {item.status === "IN_STOCK" ? (
                <ListingForm key={`publish-${item.updated_at}`} item={item} mode="publish" onSaved={(next) => handleSaved(next, "Item publicado no catálogo")} />
              ) : panel === "edit" ? (
                <ListingForm item={item} mode="edit" onSaved={(next) => handleSaved(next, savedMessages.edit)} onCancel={() => setPanel("view")} />
              ) : panel === "unpublish" ? (
                <UnpublishForm item={item} onSaved={(next) => handleSaved(next, savedMessages.unpublish)} onCancel={() => setPanel("view")} />
              ) : (
                <ListingSummary item={item} onEdit={() => { setSaved(null); setPanel("edit"); }} onUnpublish={() => { setSaved(null); setPanel("unpublish"); }} />
              )}

              {item.photos.length > 0 && (
                <section className="card-white p-5">
                  <h2 className="display text-2xl">Fotos do item</h2>
                  <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {item.photos.map((photo, index) => (
                      <li key={photo.id} className="border border-line">
                        {/* Foto privada servida pela API; o otimizador do Next não tem acesso a ela. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.url} alt={`Foto ${index + 1} do item`} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <aside className="space-y-5">
              <section className="card-white p-5">
                <h2 className="display text-2xl">Triagem</h2>
                <dl className="mt-4 space-y-3 text-sm">
                  <div><dt className={labelClass}>Descrição interna</dt><dd className="mt-1 whitespace-pre-line">{item.description}</dd></div>
                  <div>
                    <dt className={labelClass}>Laudo {item.technical_report && `de ${item.technical_report.technician}`}</dt>
                    <dd className="mt-1 whitespace-pre-line">{item.technical_report?.description ?? "Sem laudo registrado."}</dd>
                  </div>
                  {item.requires_data_wipe && (
                    <div>
                      <dt className={labelClass}>Apagamento de dados</dt>
                      <dd className="mt-1">{item.data_wiped_at ? `${formatDateTime(item.data_wiped_at)} · ${item.data_wipe_notes}` : "Pendente"}</dd>
                    </div>
                  )}
                  {item.repair_updates.length > 0 && (
                    <div>
                      <dt className={labelClass}>Reparo</dt>
                      <dd className="mt-1 space-y-1">
                        {item.repair_updates.map((update) => (
                          <p key={update.id}>{update.note} <span className="font-mono text-xs text-slate">({update.technician}, {formatDateTime(update.created_at)})</span></p>
                        ))}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
              <section className="card-white p-5">
                <h2 className="display text-2xl">Histórico</h2>
                <ol className="mt-4 space-y-4 border-l border-line pl-5">
                  {item.status_history.map((entry) => (
                    <li key={entry.id} className="relative before:absolute before:-left-6 before:top-2 before:size-2 before:bg-lime-dark">
                      <p className="font-medium">{entry.status_label}</p>
                      <p className="font-mono text-xs text-slate">{formatDateTime(entry.created_at)}{entry.changed_by && ` · ${entry.changed_by}`}</p>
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
