"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

const CONSENT_VERSION = "1.0";

type FieldErrors = Record<string, string>;

function extractFieldErrors(body: ApiError["body"]): FieldErrors {
  const result: FieldErrors = {};
  if (!body) return result;
  for (const [field, value] of Object.entries(body)) {
    result[field] = Array.isArray(value) ? value[0] : String(value);
  }
  return result;
}

export default function CadastroPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (!consent) {
      setFieldErrors({
        privacy_consent: "É preciso aceitar o termo para criar a conta.",
      });
      return;
    }

    setLoading(true);
    try {
      await apiFetch("/api/auth/register/", {
        method: "POST",
        body: {
          name,
          email,
          password,
          privacy_consent: true,
          privacy_consent_version: CONSENT_VERSION,
        },
      });
      router.push("/painel/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setFieldErrors(extractFieldErrors(err.body));
      } else {
        setFormError("Não foi possível criar a conta agora. Tente novamente.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">Criar conta no reHard</h1>
        <p className="mt-1 text-sm text-foreground/70">
          Cadastre-se para doar equipamentos e comprar itens recondicionados.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="name" className="block text-sm font-medium">
              Nome
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-md border border-foreground/20 bg-background px-3 py-2"
            />
            <p role="alert" className="text-sm text-red-600">{fieldErrors.name}</p>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-foreground/20 bg-background px-3 py-2"
            />
            <p role="alert" className="text-sm text-red-600">{fieldErrors.email}</p>
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium">
              Senha
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-foreground/20 bg-background px-3 py-2"
            />
            <p role="alert" className="text-sm text-red-600">{fieldErrors.password}</p>
          </div>

          <div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1"
              />
              <span>
                Autorizo o tratamento dos meus dados pessoais e das fotografias
                que eu enviar, conforme a LGPD, para o funcionamento do reHard.
              </span>
            </label>
            <p role="alert" className="text-sm text-red-600">
              {fieldErrors.privacy_consent}
            </p>
          </div>

          <p role="alert" aria-live="polite" className="min-h-5 text-sm text-red-600">
            {formError}
          </p>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-foreground px-3 py-2 font-medium text-background disabled:opacity-60"
          >
            {loading ? "Criando conta..." : "Criar conta"}
          </button>
        </form>

        <p className="mt-6 text-sm">
          Já tem conta?{" "}
          <Link href="/login/" className="font-medium underline">
            Entrar
          </Link>
        </p>
      </div>
    </main>
  );
}