"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ButtonLink, Loading, Notice } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";

type Access = "loading" | "allowed" | "denied" | "error";

/**
 * Mostra o conteúdo apenas para técnicos. É só conforto de interface:
 * a API recusa as operações de qualquer outra função (RN15).
 */
export function TechnicianOnly({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [access, setAccess] = useState<Access>("loading");

  useEffect(() => {
    let active = true;
    apiFetch<{ role: string }>("/api/auth/me/")
      .then((user) => {
        if (active) setAccess(user.role === "TECHNICIAN" ? "allowed" : "denied");
      })
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && [401, 403].includes(reason.status)) {
          router.replace("/login/");
        } else {
          setAccess("error");
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (access === "allowed") return <>{children}</>;

  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-12">
      {access === "loading" && <Loading>Verificando acesso…</Loading>}
      {access === "error" && <Notice tone="error" role="alert">Não foi possível verificar o acesso. Recarregue a página.</Notice>}
      {access === "denied" && (
        <div className="card-white max-w-xl p-6">
          <Notice tone="error" role="alert">Esta área é exclusiva da equipe técnica do laboratório.</Notice>
          <ButtonLink href="/painel/" variant="outline" className="mt-4">Voltar ao painel</ButtonLink>
        </div>
      )}
    </main>
  );
}
