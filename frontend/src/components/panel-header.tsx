"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { Button, ButtonLink, Logo, cn } from "./ui";

const navigation = [
  { href: "/painel/", label: "Painel" },
  { href: "/painel/doacoes/", label: "Minhas doações" },
  { href: "/painel/carteira/", label: "Carteira" },
  { href: "/painel/pedidos/", label: "Meus pedidos" },
  { href: "/catalogo/", label: "Catálogo" },
];

export function PanelHeader() {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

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
      <div className="container-page grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 py-2 sm:flex sm:flex-wrap sm:gap-x-6">
        <Logo />
        <nav aria-label="Área do doador" className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-5 gap-y-2 sm:order-none">
          {navigation.map(({ href, label }) => {
            const current = href === "/painel/" ? pathname === href : pathname.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={current ? "page" : undefined} className={cn(
                "border-b-2 py-2 text-sm hover:text-lime",
                current ? "border-lime text-bone" : "border-transparent text-mist",
              )}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2 sm:ml-auto sm:gap-3">
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Nova doação</ButtonLink>
          <Button variant="outline-dark" size="sm" onClick={signOut} disabled={signingOut}>
            {signingOut ? "Saindo…" : "Sair"}
          </Button>
        </div>
        {error && <p role="alert" className="col-span-2 text-sm text-red-300 sm:basis-full">{error}</p>}
      </div>
    </header>
  );
}
