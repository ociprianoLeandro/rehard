"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ButtonLink, cn } from "./ui";

type Account = { name: string; role: string };
type State = { status: "loading" } | { status: "visitor" } | { status: "signed-in"; account: Account };

/** Área da conta no cabeçalho público: "Entrar" para visitante; painel e nome para quem está logado. */
export function HeaderAccount() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    // Só muda o que o cabeçalho mostra; as páginas privadas continuam protegidas pela API.
    apiFetch<Account>("/api/auth/me/")
      .then((account) => active && setState({ status: "signed-in", account }))
      .catch(() => active && setState({ status: "visitor" }));
    return () => { active = false; };
  }, []);

  if (state.status === "signed-in") {
    const { name, role } = state.account;
    const admin = role === "ADMIN";
    const technician = role === "TECHNICIAN";
    const firstName = name.trim().split(/\s+/)[0] || "Minha conta";
    const destination = admin ? "Ir para a gestão, " : technician ? "Ir para o laboratório, " : "Ir para o meu painel, ";
    return (
      <div className="flex items-center gap-3 sm:gap-5">
        <Link
          href={admin ? "/gestao/" : "/painel/"}
          className="flex min-w-0 items-center gap-2 py-2 text-sm transition-colors hover:text-lime"
          title={name}
        >
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center bg-lime font-mono text-xs font-bold text-ink">
            {firstName.charAt(0).toUpperCase()}
          </span>
          <span className="max-w-[9rem] truncate">
            <span className="sr-only">{destination}</span>
            {firstName}
          </span>
        </Link>
        {admin ? (
          <ButtonLink href="/gestao/" size="sm">Gestão</ButtonLink>
        ) : technician ? (
          // O técnico não doa pela própria conta (RN15): o atalho é o laboratório.
          <ButtonLink href="/painel/" size="sm">Laboratório</ButtonLink>
        ) : (
          <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
        )}
      </div>
    );
  }

  return (
    // Enquanto confere a sessão, reserva o espaço sem mostrar "Entrar" para quem já está logado.
    <div className={cn("flex items-center gap-3 sm:gap-5", state.status === "loading" && "invisible")} aria-hidden={state.status === "loading" || undefined}>
      <Link href="/login/" className="py-2 text-sm transition-colors hover:text-lime">Entrar</Link>
      <ButtonLink href="/painel/doacoes/nova/" size="sm">Quero doar</ButtonLink>
    </div>
  );
}
