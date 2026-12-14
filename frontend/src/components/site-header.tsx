import Link from "next/link";
import { ButtonLink, Logo } from "./ui";

const links = [
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/#triagem", label: "Triagem" },
  { href: "/catalogo/", label: "Catálogo" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-line bg-ink text-bone">
      <div className="container-page flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
        <Logo />
        {/* No celular o menu desce para uma segunda linha, com os três destinos. */}
        <nav
          aria-label="Navegação principal"
          className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto text-sm md:order-none md:mx-0 md:w-auto md:gap-2"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="shrink-0 border-b-2 border-transparent px-1 py-2 text-mist transition-colors hover:border-lime hover:text-bone md:px-2"
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link href="/login/" className="py-2 text-sm transition-colors hover:text-lime">Entrar</Link>
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="tech-grid border-t border-ink-line bg-ink text-bone">
      <div className="container-page grid gap-8 py-10 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-mist">
            Doação, triagem e reaproveitamento de hardware em João Pessoa, PB. O que volta a funcionar ganha nova casa; o
            resto segue para reciclagem responsável.
          </p>
        </div>
        <nav aria-label="Rodapé: plataforma" className="text-sm">
          <p className="font-mono text-xs uppercase tracking-wider text-lime">Plataforma</p>
          <ul className="mt-3 space-y-2">
            <li><Link href="/catalogo/" className="text-mist transition-colors hover:text-bone">Ver o catálogo</Link></li>
            <li><Link href="/#como-funciona" className="text-mist transition-colors hover:text-bone">Como funciona</Link></li>
            <li><Link href="/#triagem" className="text-mist transition-colors hover:text-bone">Triagem no laboratório</Link></li>
          </ul>
        </nav>
        <nav aria-label="Rodapé: conta" className="text-sm">
          <p className="font-mono text-xs uppercase tracking-wider text-lime">Conta</p>
          <ul className="mt-3 space-y-2">
            <li><Link href="/login/" className="text-mist transition-colors hover:text-bone">Acessar minha conta</Link></li>
            <li><Link href="/cadastro/" className="text-mist transition-colors hover:text-bone">Cadastrar-se</Link></li>
            <li><Link href="/painel/doacoes/nova/" className="text-mist transition-colors hover:text-bone">Doar um equipamento</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-ink-line">
        <p className="container-page py-4 font-mono text-xs text-mist">reHard · hardware com segunda vida</p>
      </div>
    </footer>
  );
}
