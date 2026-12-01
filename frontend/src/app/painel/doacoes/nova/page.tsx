"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ApiError, apiFetch } from "@/lib/api";

type PhotoRules = {
  extensions: string[];
  max_size_bytes: number;
  max_count: number;
};

type Registration = {
  categories: { id: number; name: string; estimated_points: number | null }[];
  terms: { version: string; text: string };
  delivery_instructions: string;
  photo_rules: PhotoRules;
};

type Donation = {
  id: number;
  status_label: string;
  photos: { id: number; url: string }[];
};

type FieldErrors = Record<string, string>;

const REGISTRATION_URL = "/api/donations/registration/";
const TEXT_LIMIT = 2000;
const controlClass = "mt-1 w-full min-w-0 rounded-md border border-foreground/20 bg-background px-3 py-2";
const buttonClass = "w-full rounded-md bg-foreground px-4 py-3 font-medium text-background disabled:opacity-60 sm:w-auto";

function photoSizeLabel(bytes: number) {
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

function validatePhotos(photos: File[], rules: PhotoRules) {
  if (!photos.length) return "Selecione pelo menos uma foto.";
  if (photos.length > rules.max_count) return `Envie até ${rules.max_count} fotos.`;

  for (const photo of photos) {
    const name = photo.name.toLowerCase();
    if (!rules.extensions.some((extension) => name.endsWith(extension))) {
      return `O arquivo ${photo.name} tem uma extensão inválida.`;
    }
    if (!photo.size) return `O arquivo ${photo.name} está vazio.`;
    if (photo.size > rules.max_size_bytes) {
      return `O arquivo ${photo.name} excede ${photoSizeLabel(rules.max_size_bytes)}.`;
    }
  }

  return "";
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message && (
    <p id={id} role="alert" className="mt-1 text-sm text-red-700 [overflow-wrap:anywhere] dark:text-red-300">
      {message}
    </p>
  );
}

function DeliveryInstructions({ text }: { text: string }) {
  return (
    <section className="rounded-lg border border-foreground/15 bg-foreground/5 p-4">
      <h2 className="font-semibold">Entrega em João Pessoa</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{text}</p>
    </section>
  );
}

export default function NovaDoacaoPage() {
  const router = useRouter();
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [category, setCategory] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [donation, setDonation] = useState<Donation | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<Registration>(REGISTRATION_URL)
      .then((data) => {
        if (active) setRegistration(data);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          router.replace("/login/");
        } else {
          setLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  const selectedCategory = registration?.categories.find((item) => String(item.id) === category);
  const errorSummary = formError || (Object.values(errors).some(Boolean) ? "Revise os campos indicados." : "");

  function setFieldError(name: string, message = "") {
    setErrors((current) => (
      (current[name] ?? "") === message ? current : { ...current, [name]: message }
    ));
  }

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    if (!registration || !event.currentTarget.files?.length) return;
    const selection = [...photos, ...event.currentTarget.files];
    event.currentTarget.value = "";
    const message = validatePhotos(selection, registration.photo_rules);
    setFieldError("photos", message);
    if (!message) setPhotos(selection);
  }

  function removePhoto(index: number) {
    setPhotos((current) => current.filter((_, position) => position !== index));
    setFieldError("photos");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!registration || submitting) return;

    const formData = new FormData(event.currentTarget);
    const fieldErrors: FieldErrors = {};
    if (!selectedCategory) {
      fieldErrors.category = "Selecione uma categoria.";
    } else if (selectedCategory.estimated_points === null) {
      fieldErrors.category = "Esta categoria está temporariamente indisponível para doação.";
    }

    for (const [field, emptyMessage] of [
      ["description", "Descreva o equipamento."],
      ["reported_defect", "Informe o defeito ou escreva ‘Sem defeito aparente’."],
    ]) {
      const value = String(formData.get(field) ?? "").trim();
      if (!value) fieldErrors[field] = emptyMessage;
      formData.set(field, value);
    }

    const photoError = validatePhotos(photos, registration.photo_rules);
    if (photoError) fieldErrors.photos = photoError;
    if (!termsAccepted) fieldErrors.terms_accepted = "Aceite o termo de doação para continuar.";

    setErrors(fieldErrors);
    setFormError("");
    if (Object.keys(fieldErrors).length) {
      const firstInvalidField = Object.keys(fieldErrors)[0];
      event.currentTarget.querySelector<HTMLElement>(`#${firstInvalidField}`)?.focus();
      return;
    }

    formData.set("terms_accepted", "true");
    formData.set("terms_version", registration.terms.version);
    for (const photo of photos) formData.append("photos", photo);

    setSubmitting(true);
    try {
      setDonation(await apiFetch<Donation>("/api/donations/", { method: "POST", body: formData }));
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        router.replace("/login/");
      } else if (error instanceof ApiError && error.status === 400 && error.body) {
        const messages: FieldErrors = {};
        for (const [field, value] of Object.entries(error.body)) {
          if (typeof value === "string") messages[field] = value;
          if (Array.isArray(value)) messages[field] = value.filter((message) => typeof message === "string").join(" ");
        }
        setErrors(messages);
        setFormError(messages.non_field_errors || messages.detail || "");

        if (messages.terms_version) {
          setTermsAccepted(false);
          try {
            setRegistration(await apiFetch<Registration>(REGISTRATION_URL));
          } catch {
            setFormError("Não foi possível carregar o termo atualizado. Tente novamente.");
          }
        }
      } else {
        setFormError("Não foi possível registrar a doação agora. Tente novamente.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/painel/" className="text-sm font-medium underline underline-offset-4">
        Voltar ao painel
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">Registrar doação</h1>

      {!registration && !loadError && <p className="mt-4" role="status">Carregando formulário…</p>}
      {loadError && <p className="mt-4" role="alert">Não foi possível carregar o formulário. Recarregue a página para tentar novamente.</p>}

      {registration && donation && (
        <div className="mt-6 space-y-5">
          <div role="status">
            <h2 className="text-xl font-semibold">Doação registrada</h2>
            <p className="mt-1 text-sm">Doação nº {donation.id} · {donation.status_label}</p>
          </div>
          <DeliveryInstructions text={registration.delivery_instructions} />
          <section>
            <h2 className="font-semibold">Fotos enviadas</h2>
            <ul className="mt-2 flex flex-wrap gap-3">
              {donation.photos.map((photo, index) => (
                <li key={photo.id}>
                  <a href={photo.url} className="text-sm underline underline-offset-4">
                    Baixar foto {index + 1}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {registration && !donation && (
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <fieldset className="min-w-0 space-y-5" disabled={submitting}>
            <div>
              <label htmlFor="category" className="block text-sm font-medium">Categoria</label>
              <select
                id="category"
                name="category"
                required
                value={category}
                aria-invalid={Boolean(errors.category)}
                aria-describedby={errors.category ? "category-error" : undefined}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setFieldError("category");
                }}
                className={controlClass}
              >
                <option value="">Selecione uma categoria</option>
                {registration.categories.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
              <FieldError id="category-error" message={errors.category} />
            </div>

            <section className="rounded-lg border border-foreground/15 bg-foreground/5 p-4" aria-labelledby="estimate-title">
              <h2 id="estimate-title" className="font-semibold">Estimativa de pontos</h2>
              <p className="mt-2 text-sm" role="status">
                {selectedCategory
                  ? selectedCategory.estimated_points === null
                    ? "Estimativa temporariamente indisponível para esta categoria."
                    : <strong className="text-lg">{selectedCategory.estimated_points.toLocaleString("pt-BR")} pontos estimados</strong>
                  : "Selecione uma categoria para ver a estimativa."}
              </p>
              <p className="mt-1 text-sm text-foreground/75">Os pontos finais serão definidos após a triagem do equipamento.</p>
            </section>

            <div>
              <label htmlFor="description" className="block text-sm font-medium">Descrição do equipamento</label>
              <textarea
                id="description"
                name="description"
                required
                rows={3}
                maxLength={TEXT_LIMIT}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? "description-error" : undefined}
                onChange={() => setFieldError("description")}
                className={`${controlClass} resize-y`}
              />
              <FieldError id="description-error" message={errors.description} />
            </div>

            <div>
              <label htmlFor="reported_defect" className="block text-sm font-medium">Defeito relatado</label>
              <p id="defect-help" className="mt-1 text-sm text-foreground/75">Se não identificou defeitos, informe “Sem defeito aparente”.</p>
              <textarea
                id="reported_defect"
                name="reported_defect"
                required
                rows={3}
                maxLength={TEXT_LIMIT}
                aria-invalid={Boolean(errors.reported_defect)}
                aria-describedby={errors.reported_defect ? "defect-help defect-error" : "defect-help"}
                onChange={() => setFieldError("reported_defect")}
                className={`${controlClass} resize-y`}
              />
              <FieldError id="defect-error" message={errors.reported_defect} />
            </div>

            <div>
              <label htmlFor="photos" className="block text-sm font-medium">Fotografias do equipamento</label>
              <p id="photos-help" className="mt-1 text-sm text-foreground/75">
                De 1 a {registration.photo_rules.max_count} fotos em {registration.photo_rules.extensions.map((extension) => extension.slice(1).toUpperCase()).join(", ")}, até {photoSizeLabel(registration.photo_rules.max_size_bytes)} por foto.
              </p>
              <div className="relative mt-2 inline-flex">
                <input
                  id="photos"
                  type="file"
                  multiple
                  accept={registration.photo_rules.extensions.join(",")}
                  aria-required="true"
                  aria-invalid={Boolean(errors.photos)}
                  aria-describedby={errors.photos ? "photos-help photos-error" : "photos-help"}
                  onChange={addPhotos}
                  className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                />
                <span aria-hidden="true" className="rounded-md border border-foreground/20 px-3 py-2 text-sm font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">
                  Adicionar fotos
                </span>
              </div>
              <FieldError id="photos-error" message={errors.photos} />
              {photos.length > 0 && (
                <ul className="mt-2 divide-y divide-foreground/15 text-sm" aria-label="Fotos selecionadas">
                  {photos.map((photo, index) => (
                    <li key={`${index}-${photo.name}`} className="flex items-center justify-between gap-3 py-1">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{photo.name}</span>
                      <button
                        type="button"
                        className="shrink-0 rounded px-2 py-2 underline underline-offset-4"
                        aria-label={`Remover ${photo.name}`}
                        onClick={() => removePhoto(index)}
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <DeliveryInstructions text={registration.delivery_instructions} />

            <section className="rounded-lg border border-foreground/15 p-4" aria-labelledby="terms-title">
              <h2 id="terms-title" className="font-semibold">Termo de doação</h2>
              <p className="mt-1 text-sm text-foreground/75">Versão {registration.terms.version}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{registration.terms.text}</p>
              <label className="mt-4 flex items-start gap-3 text-sm font-medium">
                <input
                  id="terms_accepted"
                  type="checkbox"
                  required
                  checked={termsAccepted}
                  aria-invalid={Boolean(errors.terms_accepted || errors.terms_version)}
                  aria-describedby={errors.terms_accepted || errors.terms_version ? "terms-error" : undefined}
                  onChange={(event) => {
                    setTermsAccepted(event.target.checked);
                    setFieldError("terms_accepted");
                    setFieldError("terms_version");
                  }}
                  className="mt-0.5 size-4 shrink-0"
                />
                Li e aceito o termo de doação.
              </label>
              <FieldError id="terms-error" message={errors.terms_accepted || errors.terms_version} />
            </section>

            <FieldError id="form-error" message={errorSummary} />
            <button type="submit" className={buttonClass}>
              {submitting ? "Registrando doação…" : "Confirmar doação"}
            </button>
          </fieldset>
        </form>
      )}
    </main>
  );
}
