"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { usePanelAccount } from "./panel-account";
import { Button, ButtonLink, Logo, cn } from "./ui";

type NavLink = { href: string; label: string; exact?: boolean };

const donorNavigation: NavLink[] = [
  { href: "/painel/", label: "Painel", exact: true },
  { href: "/painel/doacoes/", label: "Minhas doações" },
  { href: "/painel/carteira/", label: "Carteira" },
  { href: "/painel/pedidos/", label: "Meus pedidos" },
  { href: "/catalogo/", label: "Catálogo" },
];

// O técnico vê só o trabalho do laboratório: doar, carteira e compras são do usuário (RN15).
const labNavigation: NavLink[] = [
  { href: "/painel/", label: "Início", exact: true },
  { href: "/painel/laboratorio/triagem/", label: "Triagem" },
  { href: "/painel/laboratorio/", label: "Reparos e reciclagem", exact: true },
  { href: "/catalogo/", label: "Catálogo" },
];

export function PanelHeader() {
  const pathname = usePathname();
  const account = usePanelAccount();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  const technician = account.status === "ready" && account.role === "TECHNICIAN";
  // Enquanto a função não chega, não mostra menu de doador para quem é técnico.
  const links = account.status === "loading" ? [] : technician ? labNavigation : donorNavigation;

  async function signOut() {
    setSigningOut(true);
    setError("");
    try {
      await apiFetch("/api/auth/logout/", { method: "POST" });
      window.location.replace("/login/");
    } catch {
      setError("Não foi possível encerrar a sessão. Tente novamente.");
      setSigningOut(false);
    }
  }

  return (
    <header className="border-b border-ink-line bg-ink text-bone">
      <div className="container-page grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:flex sm:flex-wrap sm:gap-x-6">
        <div className="flex min-w-0 items-center gap-3">
          <Logo />
          {technician && (
            <span className="border border-lime px-1.5 py-0.5 font-mono text-[0.65rem] uppercase tracking-wider text-lime">
              Laboratório
            </span>
          )}
        </div>
        <nav
          aria-label={technician ? "Área do laboratório" : "Área do doador"}
          className="col-span-2 row-start-2 -mx-1 flex min-h-10 items-center gap-x-4 overflow-x-auto px-1 max-sm:[mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:order-none sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 lg:gap-x-5"
        >
          {links.map(({ href, label, exact }) => {
            const current = exact ? pathname === href : pathname.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={current ? "page" : undefined} className={cn(
                "shrink-0 border-b-2 py-2 text-sm transition-colors hover:text-lime",
                current ? "border-lime text-bone" : "border-transparent text-mist",
              )}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 sm:ml-auto sm:gap-3">
          {account.status !== "loading" && !technician && (
            <ButtonLink href="/painel/doacoes/nova/" size="sm">Nova doação</ButtonLink>
          )}
          <Button variant="outline-dark" size="sm" onClick={signOut} disabled={signingOut}>
            {signingOut ? "Saindo…" : "Sair"}
          </Button>
        </div>
        {error && <p role="alert" className="col-span-2 text-sm text-red-300 sm:basis-full">{error}</p>}
      </div>
    </header>
  );
}
