"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { Button, ButtonLink, Logo, cn } from "./ui";

const navigation = [
  { href: "/painel/", label: "Painel", icon: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" },
  { href: "/painel/doacoes/", label: "Minhas doações", icon: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M7.5 5l9 4" },
  { href: "/painel/carteira/", label: "Carteira", icon: "M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-2m-17-9a2 2 0 0 0 2 2h15a1 1 0 0 1 1 1v5h-6a3 3 0 0 1 0-6m1 3h.01" },
  { href: "/painel/pedidos/", label: "Meus pedidos", icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7" },
  { href: "/catalogo/", label: "Catálogo", icon: "M3 7l2-4h14l2 4v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 12v9h14v-9M9 21v-5h6v5" },
];
const lab = {
  href: "/painel/laboratorio/",
  label: "Laboratório",
  icon: "M9 3h6m-5 0v7l-5.4 7.8A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.7-3.2L14 10V3m-6 13h8",
};

export function PanelShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const [technician, setTechnician] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ role: string }>("/api/auth/me/")
      .then((user) => { if (active) setTechnician(user.role === "TECHNICIAN"); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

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

  const links = technician ? [navigation[0], lab, ...navigation.slice(1)] : navigation;
  const currentPath = pathname.replace(/\/$/, "");

  return (
    <>
      <header className="border-b border-line bg-paper-2">
        <div className="flex min-h-16 items-center justify-between gap-2 px-4 sm:px-6 lg:px-7">
          <Logo />
          <div className="flex items-center gap-2 sm:gap-3">
            <ButtonLink href="/painel/doacoes/nova/" size="sm">Nova doação</ButtonLink>
            <Button variant="ghost" size="sm" onClick={signOut} disabled={signingOut}>
              {signingOut ? "Saindo…" : "Sair"}
            </Button>
          </div>
        </div>
        {error && <p role="alert" className="px-4 pb-3 text-sm text-red-800 sm:px-6">{error}</p>}
      </header>
      <div className="min-w-0 flex-1 lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Área do doador" className="border-b border-line bg-paper-2 px-3 py-2 sm:px-5 lg:border-ink-line lg:border-r lg:border-b-0 lg:bg-ink lg:p-4">
          <ul className="flex flex-wrap gap-x-1 gap-y-1 lg:sticky lg:top-4 lg:flex-col lg:gap-1.5">
            {links.map(({ href, label, icon }) => {
              const basePath = href.replace(/\/$/, "");
              const exact = currentPath === basePath;
              const active = exact || (href !== "/painel/" && currentPath.startsWith(href));
              return (
                <li key={href}>
                  <Link href={href} aria-current={exact ? "page" : active ? "location" : undefined} className={cn(
                    "flex min-h-11 items-center gap-2 rounded-control px-2.5 text-sm font-bold transition-colors lg:gap-3 lg:px-3 lg:focus-visible:outline-action",
                    active ? "bg-lime-soft text-ink lg:bg-ink-2 lg:text-action" : "text-slate hover:bg-paper hover:text-ink lg:text-mist lg:hover:bg-ink-2 lg:hover:text-bone",
                  )}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="hidden size-4 shrink-0 lg:block">
                      <path d={icon} />
                    </svg>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
