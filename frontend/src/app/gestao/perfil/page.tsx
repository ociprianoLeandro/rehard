"use client";

import { useState, type FormEvent } from "react";
import { AdminTitle } from "@/components/admin/admin-shell";
import { Button, Loading, Notice } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { firstError, formatDate, formatDateTime, formatNumber, useAdminData, type AdminProfile } from "@/lib/admin";

const fieldClass = "mt-1 min-h-11 w-full border border-line bg-white px-3";
const labelClass = "font-mono text-xs uppercase tracking-wider text-slate";

function NameForm({ initial }: { initial: string }) {
  const [name, setName] = useState(initial);
  const [status, setStatus] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const saved = await apiFetch<{ name: string }>("/api/auth/me/", { method: "PATCH", body: { name } });
      setName(saved.name);
      setStatus({ tone: "success", text: "Nome atualizado." });
    } catch (reason) {
      const text = reason instanceof ApiError ? firstError(reason.body, "name") : "";
      setStatus({ tone: "error", text: text || "Não foi possível salvar o nome." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className={labelClass}>Nome</span>
        <input required maxLength={150} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} autoComplete="name" />
      </label>
      {status && <Notice tone={status.tone} role={status.tone === "error" ? "alert" : "status"}>{status.text}</Notice>}
      <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Salvando…" : "Salvar nome"}</Button>
    </form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    if (next !== repeat) {
      setErrors({ repeat: "As duas senhas novas não são iguais." });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await apiFetch("/api/auth/password/", { method: "POST", body: { current_password: current, new_password: next } });
      setCurrent(""); setNext(""); setRepeat("");
      setDone(true);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 400) {
        setErrors({
          current: firstError(reason.body, "current_password"),
          next: firstError(reason.body, "new_password"),
        });
      } else {
        setErrors({ form: "Não foi possível alterar a senha. Tente de novo." });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className={labelClass}>Senha atual</span>
        <input type="password" required value={current} onChange={(event) => setCurrent(event.target.value)} className={fieldClass} autoComplete="current-password" aria-invalid={Boolean(errors.current)} />
        {errors.current && <span role="alert" className="block text-sm text-red-800">{errors.current}</span>}
      </label>
      <label className="block">
        <span className={labelClass}>Nova senha</span>
        <input type="password" required value={next} onChange={(event) => setNext(event.target.value)} className={fieldClass} autoComplete="new-password" aria-invalid={Boolean(errors.next)} />
        {errors.next && <span role="alert" className="block text-sm text-red-800">{errors.next}</span>}
      </label>
      <label className="block">
        <span className={labelClass}>Repetir a nova senha</span>
        <input type="password" required value={repeat} onChange={(event) => setRepeat(event.target.value)} className={fieldClass} autoComplete="new-password" aria-invalid={Boolean(errors.repeat)} />
        {errors.repeat && <span role="alert" className="block text-sm text-red-800">{errors.repeat}</span>}
      </label>
      {errors.form && <Notice tone="error" role="alert">{errors.form}</Notice>}
      {done && <Notice tone="success" role="status">Senha alterada. Use a nova senha no próximo acesso.</Notice>}
      <Button type="submit" disabled={saving || !current || !next || !repeat}>{saving ? "Alterando…" : "Alterar senha"}</Button>
    </form>
  );
}

export default function GestaoPerfilPage() {
  const { data: profile, error } = useAdminData<AdminProfile>("/api/admin/profile/");

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle eyebrow="Conta" title="Meu perfil" />
      {error && <Notice tone="error" role="alert" className="mt-6">{error}</Notice>}
      {!profile && !error && <Loading className="mt-6">Carregando perfil…</Loading>}
      {profile && (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="card-white space-y-5 p-5">
            <h2 className="display text-2xl">Dados da conta</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className={labelClass}>E-mail</dt><dd className="mt-1 wrap-anywhere">{profile.email}</dd></div>
              <div><dt className={labelClass}>Função</dt><dd className="mt-1">{profile.role_label} desde {formatDate(profile.date_joined)}</dd></div>
              <div><dt className={labelClass}>Último acesso</dt><dd className="mt-1">{profile.last_login ? formatDateTime(profile.last_login) : "—"}</dd></div>
              <div>
                <dt className={labelClass}>Itens publicados</dt>
                <dd className="mt-1">
                  {formatNumber(profile.published_items)}
                  {profile.last_published_at && <span className="text-slate"> · último em {formatDate(profile.last_published_at)}</span>}
                </dd>
              </div>
            </dl>
            <NameForm initial={profile.name} />
            <p className="text-xs text-slate">E-mail e função são alterados pela equipe responsável, no painel interno.</p>
          </section>
          <section className="card-white space-y-5 p-5">
            <h2 className="display text-2xl">Alterar senha</h2>
            <PasswordForm />
          </section>
        </div>
      )}
    </main>
  );
}
