"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ButtonLink, Loading, Logo, Notice, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";

const sections = [
  { href: "/gestao/", label: "Visão geral" },
  { href: "/gestao/doacoes/", label: "Doações" },
  { href: "/gestao/estoque/", label: "Estoque e publicação" },
  { href: "/gestao/pedidos/", label: "Pedidos e Pix" },
  { href: "/gestao/pontos/", label: "Movimentações de pontos" },
];

type Account = { name: string; email: string; role: string };
type Access = { state: "loading" } | { state: "allowed"; account: Account } | { state: "denied" } | { state: "error" };

/**
 * Moldura da área do administrador: barra lateral e verificação da função.
 * A verificação aqui é só conforto de interface; a API recusa quem não é ADMIN.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [access, setAccess] = useState<Access>({ state: "loading" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<Account>("/api/auth/me/")
      .then((account) => {
        if (active) setAccess(account.role === "ADMIN" ? { state: "allowed", account } : { state: "denied" });
      })
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && [401, 403].includes(reason.status)) {
          router.replace("/login/");
        } else {
          setAccess({ state: "error" });
        }
      });
    return () => { active = false; };
  }, [router]);

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await apiFetch("/api/auth/logout/", { method: "POST" });
      window.location.replace("/login/");
    } catch {
      setSignOutError("Não foi possível sair. Tente novamente.");
      setSigningOut(false);
    }
  }

  if (access.state !== "allowed") {
    return (
      <main className="container-page flex-1 py-12">
        {access.state === "loading" && <Loading>Verificando acesso…</Loading>}
        {access.state === "error" && <Notice tone="error" role="alert">Não foi possível verificar o acesso. Recarregue a página.</Notice>}
        {access.state === "denied" && (
          <div className="card-white max-w-xl p-6">
            <Notice tone="error" role="alert">Esta área é exclusiva da administração do reHard.</Notice>
            <ButtonLink href="/painel/" variant="outline" className="mt-4">Voltar ao painel</ButtonLink>
          </div>
        )}
      </main>
    );
  }

  const linkClass = (current: boolean) => cn(
    "flex min-h-11 items-center border-l-2 px-3 text-sm transition-colors hover:text-lime",
    current ? "border-lime bg-ink-line/60 text-bone" : "border-transparent text-mist",
  );

  return (
    <div className="flex min-h-full flex-1 flex-col lg:flex-row">
      <aside className="border-b border-ink-line bg-ink text-bone lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 lg:px-5 lg:pt-6">
          <div className="flex items-baseline gap-2">
            <Logo href="/gestao/" />
            <span className="font-mono text-xs uppercase tracking-wider text-mist">Gestão</span>
          </div>
          <button
            type="button"
            className="min-h-11 border border-mist/60 px-3 text-sm lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="menu-gestao"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "Fechar" : "Menu"}
          </button>
        </div>
        <nav
          id="menu-gestao"
          aria-label="Área do administrador"
          className={cn("px-2 pb-4 lg:mt-6 lg:block", menuOpen ? "block" : "hidden")}
        >
          <ul className="space-y-1">
            {sections.map(({ href, label }) => {
              const current = href === "/gestao/" ? pathname === href : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} aria-current={current ? "page" : undefined} className={linkClass(current)} onClick={() => setMenuOpen(false)}>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 border-t border-ink-line pt-4">
            <p className="truncate px-3 text-sm text-bone">{access.account.name}</p>
            <p className="truncate px-3 font-mono text-xs text-mist">{access.account.email}</p>
            <ul className="mt-3 space-y-1">
              <li>
                <Link href="/gestao/perfil/" aria-current={pathname.startsWith("/gestao/perfil/") ? "page" : undefined} className={linkClass(pathname.startsWith("/gestao/perfil/"))} onClick={() => setMenuOpen(false)}>
                  Meu perfil
                </Link>
              </li>
              <li><Link href="/" className={linkClass(false)}>Ver o site</Link></li>
              <li>
                <button type="button" onClick={signOut} disabled={signingOut} className={cn(linkClass(false), "w-full text-left disabled:opacity-60")}>
                  {signingOut ? "Saindo…" : "Sair"}
                </button>
              </li>
            </ul>
            {signOutError && <p role="alert" className="px-3 pt-2 text-sm text-red-300">{signOutError}</p>}
          </div>
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Cabeçalho das páginas da gestão. */
export function AdminTitle({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="font-mono text-xs uppercase tracking-wider text-slate">{eyebrow}</p>}
        <h1 className="display mt-1 text-4xl sm:text-5xl">{title}</h1>
      </div>
      {actions}
    </div>
  );
}

/** Abas de filtro com contagem, reaproveitadas nas listas. */
export function FilterTabs({
  options, value, onChange, label,
}: {
  options: { value: string; label: string; count?: number; tone?: "warning" }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value || "all"}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-9 border px-3 text-sm transition-colors",
              selected ? "border-ink bg-ink text-bone" : "border-line bg-white hover:border-ink",
              !selected && option.tone === "warning" && "border-amber-400 text-amber-900",
            )}
          >
            {option.label}
            {option.count !== undefined && <span className="ml-2 font-mono text-xs opacity-75">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Paginação simples por links relativos da API. */
export function Pager({ previous, next, onGo }: { previous: string | null; next: string | null; onGo: (url: string) => void }) {
  if (!previous && !next) return null;
  return (
    <div className="mt-5 flex justify-between gap-3">
      <button type="button" disabled={!previous} onClick={() => previous && onGo(previous)} className="min-h-11 border border-ink px-4 text-sm disabled:opacity-40">← Anteriores</button>
      <button type="button" disabled={!next} onClick={() => next && onGo(next)} className="min-h-11 border border-ink px-4 text-sm disabled:opacity-40">Próximos →</button>
    </div>
  );
}
