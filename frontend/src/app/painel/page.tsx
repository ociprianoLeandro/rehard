"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

type CurrentUser = {
  name: string;
  email: string;
  role: "USER" | "TECHNICIAN" | "ADMIN";
};

const ROLE_LABELS: Record<CurrentUser["role"], string> = {
  USER: "Usuário",
  TECHNICIAN: "Técnico",
  ADMIN: "Administrador",
};

export default function PainelPage() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<CurrentUser>("/api/auth/me/")
      .then(setUser)
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          router.replace("/login/");
        } else {
          setError("Não foi possível carregar seus dados.");
        }
      });
  }, [router]);

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout/", { method: "POST" });
      router.replace("/login/");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        const detail = err.body?.detail;
        if (typeof detail === "string" && detail.startsWith("CSRF")) {
          setError("Sua sessão de segurança expirou. Recarregue a página e tente de novo.");
          return;
        }
        // Sem sessão ativa: o usuário já está deslogado.
        router.replace("/login/");
        return;
      }
      setError("Não foi possível sair agora. Tente novamente.");
    }
  }

  if (error) {
    return (
      <main className="px-4 py-12">
        <p role="alert" className="text-red-600">{error}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="px-4 py-12">
        <p>Carregando...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Olá, {user.name}</h1>
      <p className="mt-1 text-sm text-foreground/70">
        {user.email} · {ROLE_LABELS[user.role]}
      </p>

      {user.role === "TECHNICIAN" && (
        <p className="mt-6">
          <Link href="/painel/laboratorio/" className="font-medium underline">
            Ir para o laboratório
          </Link>
        </p>
      )}

      <button
        type="button"
        onClick={handleLogout}
        className="mt-6 rounded-md border border-foreground/20 px-3 py-2"
      >
        Sair
      </button>
    </main>
  );
}