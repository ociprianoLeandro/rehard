import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader() {
  return (
    <header className="border-b border-ink-line bg-ink text-bone">
      <div className="container-page flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
        <Logo />
        {/* No celular o menu desce para uma segunda linha e mostra só o catálogo. */}
        <nav aria-label="Navegação principal" className="order-last flex w-full items-center gap-7 text-sm md:order-none md:w-auto">
          <Link href="/#como-funciona" className="hidden hover:text-lime md:inline">Como funciona</Link>
          <Link href="/#triagem" className="hidden hover:text-lime md:inline">Triagem</Link>
          <Link href="/catalogo/" className="py-2 hover:text-lime md:py-0">Catálogo</Link>
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link href="/login/" className="py-2 text-sm hover:text-lime">Entrar</Link>
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
        </div>
      </div>
    </header>
  );
}
