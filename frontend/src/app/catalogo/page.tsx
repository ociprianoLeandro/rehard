import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogList } from "@/components/catalog/catalog-list";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Loading, PageTitle } from "@/components/ui";

export const metadata: Metadata = {
  title: "Catálogo",
  description: "Peças e equipamentos recondicionados disponíveis para compra no reHard.",
};

export default function CatalogPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 bg-paper">
        <section className="tech-grid border-b border-ink-line bg-ink">
          <div className="container-page py-8 sm:py-12">
            <PageTitle eyebrow="Hardware recondicionado em João Pessoa" title="Catálogo" dark />
            <p className="mt-6 max-w-xl leading-relaxed text-bone/85">
              Peças e equipamentos que passaram pela triagem do laboratório, cada um com o nível de conservação. Quem doa
              pode usar os pontos como desconto na compra.
            </p>
          </div>
        </section>
        {/* useSearchParams exige um limite Suspense; a busca e os filtros vivem na URL. */}
        <Suspense
          fallback={
            <div className="container-page py-8 sm:py-10">
              <Loading>Carregando catálogo…</Loading>
            </div>
          }
        >
          <CatalogList />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
