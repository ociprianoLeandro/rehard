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
      <main className="grid flex-1 bg-paper lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)]">
        <section className="flex justify-center px-5 py-10 sm:px-10 sm:py-14 lg:order-2" aria-labelledby="auth-heading">
          <div className="w-full min-w-0 max-w-[29rem]">
            <nav aria-label="Acesso à conta" className="grid grid-cols-2 border border-line bg-line-strong p-1">
              {AUTH_ROUTES.map((route) => (
                <Link
                  key={route.mode}
                  href={destination === PANEL_PATH ? route.href : { pathname: route.href, query: { next: destination } }}
                  aria-current={mode === route.mode ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center justify-center px-2 text-center text-sm font-medium",
                    mode === route.mode ? "bg-white text-ink" : "text-slate hover:text-ink",
                  )}
                >
                  {route.label}
                </Link>
              ))}
            </nav>

            <h1 id="auth-heading" className="display mt-8 text-4xl sm:text-5xl">
              {isRegistration ? "Criar conta no reHard" : "Entrar no reHard"}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate sm:text-base">
              {isRegistration
                ? "Crie sua conta para doar equipamentos e acompanhar o recebimento."
                : "Acesse sua conta para registrar e acompanhar doações."}
            </p>

            <AuthForm mode={mode} destination={destination} />
          </div>
        </section>

        <section
          className="relative isolate flex min-h-[15rem] items-end bg-ink px-6 py-8 text-bone sm:px-10 lg:order-1 lg:min-h-[40rem] lg:px-12 lg:pb-14 xl:px-16"
          aria-labelledby="auth-donation-heading"
        >
          <Image
            src="/img/login-bg.jpg"
            alt=""
            fill
            sizes="(min-width: 1024px) 49vw, 100vw"
            className="-z-20 object-cover object-top"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-b from-ink/15 via-ink/65 to-ink" />
          <div className="max-w-lg">
            <p className="font-mono text-xs text-lime">Doação de hardware em João Pessoa</p>
            <h2 id="auth-donation-heading" className="display mt-4 text-4xl sm:text-5xl lg:text-6xl">
              Acompanhe seu equipamento da entrega à triagem
            </h2>
            <span className="accent-bar" />
          </div>
        </section>
      </main>
    </>
  );
}
