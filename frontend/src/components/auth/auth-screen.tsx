import Image from "next/image";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { cn } from "@/components/ui";
import { AuthForm } from "./auth-form";
import type { AuthMode } from "./auth-form";

const PANEL_PATH = "/painel/";
const APP_ORIGIN = "https://rehard.local";
const PANEL_ROUTE = /^\/painel(?:[/?#]|$)/;
const AUTH_ROUTES = [
  { mode: "login", href: "/login/", label: "Entrar" },
  { mode: "register", href: "/cadastro/", label: "Criar conta" },
] as const;

function authDestination(next: string | string[] | undefined) {
  if (typeof next !== "string" || !PANEL_ROUTE.test(next)) return PANEL_PATH;

  const url = new URL(next, APP_ORIGIN);
  if (url.origin !== APP_ORIGIN || !PANEL_ROUTE.test(url.pathname)) return PANEL_PATH;

  return `${url.pathname}${url.search}${url.hash}`;
}

export function AuthScreen({ mode, next }: { mode: AuthMode; next?: string | string[] }) {
  const destination = authDestination(next);
  const isRegistration = mode === "register";

  return (
    <>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="grid flex-1 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="flex min-w-0 items-center justify-center px-4 py-8 sm:px-8 sm:py-12" aria-labelledby="auth-heading">
          <div className="w-full max-w-[29rem]">
            <h1 id="auth-heading" className="display text-[clamp(1.9rem,3.7vw,3.25rem)]">
              {isRegistration ? "Criar conta no reHard" : "Entrar no reHard"}
            </h1>
            <p className="mt-3 max-w-[40ch] text-sm leading-relaxed text-slate sm:text-base">
              {isRegistration
                ? "Acompanhe suas doações, compras e pontos em um só lugar."
                : "Acesse suas doações, pedidos e carteira de pontos."}
            </p>

            <nav aria-label="Acesso à conta" className="mt-6 flex gap-6 border-b border-line">
              {AUTH_ROUTES.map((route) => (
                <Link
                  key={route.mode}
                  href={destination === PANEL_PATH ? route.href : { pathname: route.href, query: { next: destination } }}
                  aria-current={mode === route.mode ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center border-b-2 pb-1 text-sm font-semibold transition-colors",
                    mode === route.mode ? "border-lime-dark text-ink" : "border-transparent text-slate hover:text-ink",
                  )}
                >
                  {route.label}
                </Link>
              ))}
            </nav>

            <AuthForm mode={mode} destination={destination} />
          </div>
        </section>

        <figure className="hidden min-w-0 flex-col overflow-hidden bg-ink text-bone lg:flex">
          <div className="relative min-h-[26rem] flex-1">
            <Image
              src="/art/workbench.webp"
              alt="Componentes e ferramentas organizados em uma bancada de manutenção"
              fill
              loading="eager"
              sizes="(min-width: 1024px) 55vw, 1px"
              className="object-cover object-center"
            />
          </div>
          <figcaption className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-line px-7 py-5">
            <span className="font-semibold text-bone">Recuperação de hardware em João Pessoa</span>
            <span className="text-xs text-mist">Imagem ilustrativa</span>
          </figcaption>
        </figure>
      </main>
    </>
  );
}
