import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { PageTitle } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="container-page flex flex-1 flex-col justify-center py-16 sm:py-24">
        <PageTitle eyebrow="Erro 404" title="Esta página não está disponível." />
        <p className="mt-5 max-w-xl leading-relaxed text-slate">
          O endereço pode ter mudado ou o conteúdo pode não estar mais disponível.
          Continue pela página inicial ou explore os equipamentos do catálogo.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <Link href="/" className="bg-lime px-5 py-3 font-medium text-ink">Voltar ao início</Link>
          <Link href="/catalogo/" className="border border-ink px-5 py-3 font-medium">Ver catálogo</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
