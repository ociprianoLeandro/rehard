import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

export function SiteHeader() {
  return (
    <header className="border-b border-ink-line bg-ink text-bone">
      <div className="container-page flex min-h-16 items-center justify-between gap-3 py-2">
        <Logo />
        <nav aria-label="Navegação principal" className="hidden flex-wrap items-center gap-7 text-sm md:flex">
          <Link href="/#como-funciona" className="hover:text-lime">Como funciona</Link>
          <Link href="/#triagem" className="hover:text-lime">Triagem</Link>
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link href="/login/" className="py-2 text-sm hover:text-lime">Entrar</Link>
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
        </div>
      </div>
    </header>
  );
}
