import Link from "next/link";
import { ButtonLink, Logo, cn } from "./ui";

const links = [
  { href: "/catalogo/", label: "Catálogo" },
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/#triagem", label: "Triagem" },
];

export function SiteHeader({ current }: { current?: "catalog" | "product" }) {
  return (
    <header className="border-b border-line bg-paper-2 text-ink">
      <div className="container-page grid min-h-18 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 pt-2.5 md:grid-cols-[1fr_auto_1fr] md:gap-x-5 md:py-2.5">
        <Logo />
        <nav aria-label="Navegação principal" className="col-span-2 row-start-2 -mx-2 flex flex-wrap items-center gap-x-1 md:col-span-1 md:row-auto md:mx-0 md:gap-x-2">
          {links.map(({ href, label }) => {
            const active = href === "/catalogo/" && current;
            return (
              <Link key={href} href={href} aria-current={active ? (current === "catalog" ? "page" : "location") : undefined} className={cn(
                "inline-flex min-h-11 items-center rounded-control px-2 text-sm font-bold transition-colors hover:bg-lime-soft hover:text-ink sm:px-3",
                active ? "bg-lime-soft text-ink" : "text-slate",
              )}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center justify-end gap-1.5 sm:gap-3">
          <ButtonLink href="/login/" size="sm" variant="ghost">Entrar</ButtonLink>
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="focus-on-dark border-t border-ink-line bg-ink text-bone">
      <div className="container-page grid gap-7 py-8 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-6 sm:py-11">
        <div>
          <Logo dark />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-mist">Projeto acadêmico de economia circular e recuperação de hardware em João Pessoa, PB.</p>
        </div>
        <nav aria-label="Plataforma no rodapé" className="text-sm">
          <h2 className="font-bold text-bone">Plataforma</h2>
          <ul className="mt-2">
            <li><Link href="/catalogo/" className="inline-flex min-h-9 items-center text-mist hover:text-lime">Explorar catálogo</Link></li>
            <li><Link href="/#como-funciona" className="inline-flex min-h-9 items-center text-mist hover:text-lime">Como doar</Link></li>
            <li><Link href="/#triagem" className="inline-flex min-h-9 items-center text-mist hover:text-lime">Triagem no laboratório</Link></li>
          </ul>
        </nav>
        <nav aria-label="Conta no rodapé" className="text-sm">
          <h2 className="font-bold text-bone">Conta</h2>
          <ul className="mt-2">
            <li><Link href="/login/" className="inline-flex min-h-9 items-center text-mist hover:text-lime">Acessar minha conta</Link></li>
            <li><Link href="/cadastro/" className="inline-flex min-h-9 items-center text-mist hover:text-lime">Cadastrar-se</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
