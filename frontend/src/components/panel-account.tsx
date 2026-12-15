"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Loading } from "@/components/ui";
import { apiFetch } from "@/lib/api";

export type PanelRole = "USER" | "TECHNICIAN" | "ADMIN";
export type PanelAccount =
  | { status: "loading" }
  | { status: "unknown" }
  | { status: "ready"; role: PanelRole };

const AccountContext = createContext<PanelAccount>({ status: "loading" });

/** Função de quem está no painel, consultada uma vez para o menu e para a proteção das páginas. */
export function PanelAccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<PanelAccount>({ status: "loading" });

  useEffect(() => {
    let active = true;
    apiFetch<{ role: PanelRole }>("/api/auth/me/")
      .then((user) => active && setAccount({ status: "ready", role: user.role }))
      // Sem sessão ou com falha: cada página trata o próprio erro e o redirecionamento ao login.
      .catch(() => active && setAccount({ status: "unknown" }));
    return () => { active = false; };
  }, []);

  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

export function usePanelAccount() {
  return useContext(AccountContext);
}

// Doar, acumular pontos e comprar são papéis do usuário; o técnico só opera o laboratório (RN15).
const DONOR_ONLY_PATHS = ["/painel/doacoes", "/painel/carteira", "/painel/pedidos", "/painel/compra"];

export function isDonorOnlyPath(pathname: string) {
  return DONOR_ONLY_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * Leva o técnico de volta ao início do laboratório quando abre uma página de doador.
 * É só conforto de interface: a API continua decidindo o que cada conta pode fazer.
 */
export function PanelGate({ children }: { children: ReactNode }) {
  const account = usePanelAccount();
  const pathname = usePathname();
  const router = useRouter();
  const donorOnly = isDonorOnlyPath(pathname);
  const redirect = donorOnly && account.status === "ready" && account.role === "TECHNICIAN";

  useEffect(() => {
    if (redirect) router.replace("/painel/");
  }, [redirect, router]);

  if (donorOnly && (account.status === "loading" || redirect)) {
    return (
      <main className="container-page flex-1 py-12">
        <Loading>Carregando…</Loading>
      </main>
    );
  }
  return <>{children}</>;
}
