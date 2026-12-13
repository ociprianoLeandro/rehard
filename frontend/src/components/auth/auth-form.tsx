"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Button, Notice, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";

const CONSENT_VERSION = "1.0";

export type AuthMode = "login" | "register";
type FieldErrors = Record<string, string>;

function extractErrors(body: ApiError["body"]): FieldErrors {
  return Object.fromEntries(
    Object.entries(body ?? {}).map(([field, value]) => [field, Array.isArray(value) ? value.join(" ") : value]),
  );
}

function ErrorText({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="mt-1.5 text-sm text-red-700">{message}</p> : null;
}

function Field({
  name,
  label,
  type = "text",
  autoComplete,
  error,
  hint,
  children,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete: string;
  error?: string;
  hint?: string;
  children?: ReactNode;
}) {
  const description = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ");
  return (
    <div className="min-w-0">
      <label htmlFor={name} className="label">{label}</label>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={type}
          autoComplete={autoComplete}
          autoCapitalize={type === "email" ? "none" : undefined}
          spellCheck={type === "email" ? false : undefined}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={description || undefined}
          className={cn("input text-base", Boolean(children) && "pr-24", error && "border-red-600")}
        />
        {children}
      </div>
      {hint && <p id={`${name}-hint`} className="mt-1.5 text-sm text-slate">{hint}</p>}
      <ErrorText id={`${name}-error`} message={error} />
    </div>
  );
}

export function AuthForm({ mode, destination }: { mode: AuthMode; destination: string }) {
  const isRegistration = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    const failureMessage = isRegistration
      ? "Não foi possível criar a conta agora. Tente novamente."
      : "Não foi possível entrar agora. Tente novamente.";
    setErrors({});
    setFormError("");

    const invalid: FieldErrors = {};
    if (isRegistration) {
      if (password !== data.get("password_confirmation")) {
        invalid.password_confirmation = "As senhas não coincidem.";
      }
      if (!data.has("privacy_consent")) {
        invalid.privacy_consent = "É preciso aceitar o termo para criar a conta.";
      }
    }
    if (!Object.keys(invalid).length) {
      const fields = isRegistration ? ["name", "email", "password"] : ["email", "password"];
      for (const name of fields) {
        const input = form.elements.namedItem(name);
        if (!(input instanceof HTMLInputElement)) continue;
        if (input.validity.valueMissing || (name === "name" && !input.value.trim())) {
          invalid[name] = "Este campo é obrigatório.";
        } else if (input.validity.typeMismatch) {
          invalid[name] = "Informe um e-mail válido.";
        }
      }
    }
    const firstError = Object.keys(invalid)[0];
    if (firstError) {
      setErrors(invalid);
      const input = form.elements.namedItem(firstError);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }

    setLoading(true);
    try {
      await apiFetch(isRegistration ? "/api/auth/register/" : "/api/auth/login/", {
        method: "POST",
        body: isRegistration
          ? {
              name: data.get("name"),
              email,
              password,
              privacy_consent: true,
              privacy_consent_version: CONSENT_VERSION,
            }
          : { email, password },
      });
      window.location.replace(destination);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const apiErrors = extractErrors(error.body);
        setErrors(apiErrors);
        setFormError(apiErrors.non_field_errors ?? apiErrors.detail ?? "");
        if (!Object.keys(apiErrors).length) setFormError(failureMessage);
      } else {
        setFormError(error instanceof ApiError && error.status === 401 && !isRegistration
          ? "E-mail ou senha inválidos."
          : failureMessage);
      }
      setLoading(false);
    }
  }

  return (
    <form method="post" className="mt-7" onSubmit={handleSubmit} aria-busy={loading} noValidate>
      <fieldset disabled={loading} className="min-w-0 space-y-4">
        {isRegistration && (
          <Field name="name" label="Nome completo" autoComplete="name" error={errors.name} />
        )}

        <Field name="email" label="E-mail" type="email" autoComplete="email" error={errors.email} />
        <div className={cn("grid gap-4", isRegistration && "sm:grid-cols-2")}>
          <Field
            name="password"
            label="Senha"
            type={showPassword ? "text" : "password"}
            autoComplete={isRegistration ? "new-password" : "current-password"}
            hint={isRegistration ? "Use 8 caracteres ou mais." : undefined}
            error={errors.password}
          >
            <button
              type="button"
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-controls="password"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-1 right-1 rounded-md px-3 text-sm font-medium text-slate hover:bg-paper hover:text-ink"
            >
              {showPassword ? "Ocultar" : "Mostrar"}
            </button>
          </Field>
          {isRegistration && (
            <Field
              name="password_confirmation"
              label="Confirmar senha"
              type="password"
              autoComplete="new-password"
              error={errors.password_confirmation}
            />
          )}
        </div>

        {isRegistration && (
          <div>
            <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-paper p-3 text-sm leading-relaxed", errors.privacy_consent && "border-red-600")}>
              <input
                name="privacy_consent"
                type="checkbox"
                required
                aria-invalid={errors.privacy_consent ? true : undefined}
                aria-describedby={errors.privacy_consent ? "privacy_consent-error" : undefined}
                className="mt-0.5 size-4 shrink-0 accent-ink"
              />
              <span>
                Autorizo o tratamento dos meus dados pessoais e das fotografias que eu enviar,
                conforme a LGPD, para o funcionamento do reHard.
              </span>
            </label>
            <ErrorText id="privacy_consent-error" message={errors.privacy_consent} />
          </div>
        )}

        {formError && <Notice tone="error" role="alert">{formError}</Notice>}
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {isRegistration
            ? loading ? "Criando conta…" : "Criar minha conta"
            : loading ? "Entrando…" : "Entrar"}
        </Button>
      </fieldset>
    </form>
  );
}
