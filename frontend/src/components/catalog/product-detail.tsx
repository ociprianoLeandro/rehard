"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink, Loading, Notice, PageTitle } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { CATALOG_URL, conditionDescription, type CatalogItemDetail } from "@/lib/catalog";
import { formatMoney } from "@/lib/orders";
import { ConditionBadge } from "./condition-badge";
import { ProductPhoto } from "./product-card";

function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const [selected, setSelected] = useState(0);
  const current = photos[selected] ?? null;

  return (
    <div className="min-w-0">
      <div className="card-white overflow-hidden">
        <ProductPhoto key={current ?? "none"} src={current} alt={name} className="border-b-0" />
      </div>
      {photos.length > 1 && (
        <ul aria-label="Fotos do produto" className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((src, index) => (
            <li key={src} className="shrink-0">
              <button
                type="button"
                aria-label={`Ver foto ${index + 1} de ${photos.length}`}
                aria-pressed={index === selected}
                onClick={() => setSelected(index)}
                className={
                  index === selected
                    ? "block border-2 border-lime-dark focus-visible:outline-2 focus-visible:outline-offset-2"
                    : "block border-2 border-transparent opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2"
                }
              >
                {/* Miniatura servida pela API do reHard; fora do otimizador do Next. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" loading="lazy" decoding="async" className="size-16 object-cover sm:size-20" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Botão de compra; a conta técnica só consulta o catálogo (RN15). */
function PurchaseAction({ itemId }: { itemId: number }) {
  const [technician, setTechnician] = useState(false);

  useEffect(() => {
    let active = true;
    // Visitante recebe 403 aqui e continua vendo o botão; o login vem na compra.
    apiFetch<{ role: string }>("/api/auth/me/")
      .then((user) => active && setTechnician(user.role === "TECHNICIAN"))
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (technician) {
    return (
      <p role="status" className="mt-5 border border-line bg-paper-2 p-3 text-sm text-slate">
        Conta da equipe técnica: o catálogo fica só para consulta. Compras são feitas por contas de usuário.
      </p>
    );
  }
  return (
    <ButtonLink href={`/painel/compra/${itemId}/`} size="lg" className="mt-5 w-full">
      Comprar <span aria-hidden="true">→</span>
    </ButtonLink>
  );
}

function wipeText(item: CatalogItemDetail) {
  if (!item.requires_data_wipe) return "Não se aplica a esta categoria";
  return item.data_wiped ? "Dados apagados com segurança pelo laboratório" : "Pendente";
}

function Detail({ item }: { item: CatalogItemDetail }) {
  return (
    <>
      <section className="tech-grid border-b border-ink-line bg-ink">
        <div className="container-page py-8 sm:py-12">
          <Link href="/catalogo/" className="inline-flex min-h-11 items-center font-mono text-xs text-mist hover:text-bone">← Voltar ao catálogo</Link>
          <PageTitle className="mt-5" eyebrow={item.category} title={item.name} dark size="md" />
        </div>
      </section>

      <div className="container-page grid gap-6 py-8 sm:py-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10">
        <Gallery key={item.id} photos={item.photos} name={item.name} />

        <div className="min-w-0 space-y-6">
          <section className="card-white p-5 sm:p-6">
            <p className="display text-5xl" aria-label={`Preço ${formatMoney(item.price)}`}>{formatMoney(item.price)}</p>
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <ConditionBadge level={item.condition_level} />
              <span className="min-w-0 text-slate">{conditionDescription(item.condition_level_label)}</span>
            </p>
            {item.available ? (
              <PurchaseAction itemId={item.id} />
            ) : (
              <div role="status" className="mt-5 border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                Este item está reservado por outro comprador. Se a reserva expirar, ele volta a ficar disponível.
              </div>
            )}
            <p className="mt-3 text-xs text-slate">Pague com Pix. Pontos de doação podem ser usados como desconto.</p>
          </section>

          <section className="card-white p-5 sm:p-6">
            <h2 className="display text-3xl">Descrição</h2>
            <p className="mt-3 whitespace-pre-line wrap-anywhere leading-relaxed">{item.description}</p>
          </section>

          <section className="card-white p-5 sm:p-6" aria-labelledby="laudo-titulo">
            <h2 id="laudo-titulo" className="display text-3xl">Laudo técnico</h2>
            {item.report ? (
              <p className="mt-3 whitespace-pre-line wrap-anywhere leading-relaxed">{item.report}</p>
            ) : (
              <p className="mt-3 text-slate">O laudo deste item não está disponível.</p>
            )}
          </section>

          <section className="card-white p-5 sm:p-6">
            <h2 className="display text-3xl">Informações</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div><dt className="font-mono text-xs text-slate">Categoria</dt><dd>{item.category}</dd></div>
              <div><dt className="font-mono text-xs text-slate">Conservação</dt><dd>{item.condition_level_label}</dd></div>
              <div className="sm:col-span-2">
                <dt className="font-mono text-xs text-slate">Apagamento seguro de dados</dt>
                <dd>{wipeText(item)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

function ProductDetailLoader({ id }: { id: string }) {
  const [item, setItem] = useState<CatalogItemDetail | null>(null);
  const [error, setError] = useState<"missing" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    apiFetch<CatalogItemDetail>(`${CATALOG_URL}${encodeURIComponent(id)}/`)
      .then((result) => {
        if (active) setItem(result);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof ApiError && reason.status === 404 ? "missing" : "failed");
      });

    return () => {
      active = false;
    };
  }, [id, attempt]);

  if (error === "missing") {
    return (
      <main className="container-page flex-1 py-12">
        <section className="card-white p-5 sm:p-8">
          <h1 className="display text-4xl">Produto indisponível</h1>
          <p className="mt-3 text-slate">Este item não está mais no catálogo ou o endereço está incorreto.</p>
          <ButtonLink href="/catalogo/" className="mt-5">Ver o catálogo</ButtonLink>
        </section>
      </main>
    );
  }

  if (error === "failed") {
    return (
      <main className="container-page flex-1 py-12">
        <div className="card-white p-5 sm:p-6">
          <Notice tone="error" role="alert">Não foi possível carregar o produto.</Notice>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setError(null);
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </Button>
        </div>
      </main>
    );
  }

  if (!item) {
    return (
      <main className="container-page flex-1 py-12" aria-busy="true">
        <Loading>Carregando produto…</Loading>
      </main>
    );
  }

  return <main className="flex-1 bg-paper"><Detail item={item} /></main>;
}

export function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  return <ProductDetailLoader key={id} id={id} />;
}
