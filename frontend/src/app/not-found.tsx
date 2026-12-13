import { SiteHeader, SiteFooter } from "@/components/site-header";
import { ButtonLink, PageTitle } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="container-page flex flex-1 flex-col justify-center py-12 sm:py-20">
        <PageTitle eyebrow="Erro 404" title="Esta página não está disponível." />
        <p className="mt-5 max-w-xl leading-relaxed text-slate">
          O endereço pode ter mudado ou o conteúdo pode não estar mais disponível.
          Continue pela página inicial ou explore os equipamentos do catálogo.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <ButtonLink href="/">Voltar ao início</ButtonLink>
          <ButtonLink href="/catalogo/" variant="outline">Ver catálogo</ButtonLink>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
