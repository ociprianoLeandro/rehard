"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Button, ButtonLink, Loading, Notice, PageTitle, StatusPill, cn } from "@/components/ui";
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

type SelectedPhoto = { file: File; preview: string };
type EquipmentField = "category" | "description" | "reported_defect";
type Field = EquipmentField | "photos" | "terms_accepted";
type FieldErrors = Partial<Record<Field, string>>;

const REGISTRATION_URL = "/api/donations/registration/";
const DONATIONS_URL = "/painel/doacoes/";
const TEXT_LIMIT = 2000;
const STEPS = [
  { title: "Equipamento", fields: ["category", "description"] },
  { title: "Defeito e fotos", fields: ["reported_defect", "photos"] },
  { title: "Estimativa e termo", fields: ["terms_accepted"] },
  { title: "Revisão", fields: [] },
] as const satisfies ReadonlyArray<{ title: string; fields: readonly Field[] }>;
const REVIEW_STEP = STEPS.length - 1;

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

function photoSizeLabel(bytes: number) {
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MiB`;
}

function errorMessage(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(errorMessage).filter(Boolean).join(" ");
  if (value && typeof value === "object") return errorMessage(Object.values(value));
  return "";
}

function FieldError({ field, message }: { field: Field; message?: string }) {
  return message && (
    <p id={`${field}-error`} role="alert" className="mt-2 text-sm text-red-700 [overflow-wrap:anywhere]">
      {message}
    </p>
  );
}

function DeliveryInstructions({ text }: { text: string }) {
  return (
    <section className="card px-4 py-4 sm:px-5">
      <h3 className="font-medium">Entrega em João Pessoa</h3>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate [overflow-wrap:anywhere]">{text}</p>
    </section>
  );
}

function PhotoPicker({
  photos,
  rules,
  error,
  onChange,
  onRemove,
}: {
  photos: SelectedPhoto[];
  rules: PhotoRules;
  error?: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove: (preview: string) => void;
}) {
  const formats = rules.extensions.map((extension) => extension.slice(1).toUpperCase()).join(", ");

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor="photos" className="label">Fotografias do equipamento</label>
        <p aria-live="polite" className="text-sm font-medium text-lime-dark">
          {photos.length} de {rules.max_count}
        </p>
      </div>
      <p id="photos-help" className="text-sm text-slate">
        De 1 a {rules.max_count} fotos em {formats}, até {photoSizeLabel(rules.max_size_bytes)} por foto.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map(({ file, preview }) => (
          <figure key={preview} className="relative min-w-0 border border-line bg-ink-2">
            <Image
              src={preview}
              alt=""
              width={240}
              height={160}
              unoptimized
              className="aspect-[3/2] w-full object-cover"
            />
            <figcaption className="truncate bg-ink px-2 py-1.5 font-mono text-xs text-bone" title={file.name}>
              {file.name}
            </figcaption>
            <button
              type="button"
              aria-label={`Remover ${file.name}`}
              onClick={() => onRemove(preview)}
              className="absolute right-0 top-0 grid size-9 place-items-center bg-ink text-xl text-bone hover:bg-ink-2"
            >
              <span aria-hidden="true">×</span>
            </button>
          </figure>
        ))}
        <div className="relative min-h-24 border-2 border-dashed border-ink bg-paper-2">
          <input
            id="photos"
            type="file"
            multiple
            accept={rules.extensions.join(",")}
            aria-required="true"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "photos-help photos-error" : "photos-help"}
            onChange={onChange}
            className="peer absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none flex h-full min-h-24 flex-col items-center justify-center px-2 text-center text-sm font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2"
          >
            <span className="font-display text-2xl text-lime-dark">+</span>
            Adicionar fotos
          </span>
        </div>
      </div>
      <FieldError field="photos" message={error} />
    </div>
  );
}

export default function NovaDoacaoPage() {
  const router = useRouter();
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState(0);
  const [equipment, setEquipment] = useState<Record<EquipmentField, string>>({
    category: "",
    description: "",
    reported_defect: "",
  });
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photoSelectionError, setPhotoSelectionError] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [donation, setDonation] = useState<Donation | null>(null);
  const previewUrls = useRef(new Set<string>());
  const focusTarget = useRef<string>(null);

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

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (focusTarget.current && !submitting) {
      document.getElementById(focusTarget.current)?.focus();
      focusTarget.current = null;
    }
  });

  const selectedCategory = registration?.categories.find((category) => String(category.id) === equipment.category);
  const estimatedPoints = selectedCategory?.estimated_points;
  const estimateText = estimatedPoints == null ? "" : `${estimatedPoints.toLocaleString("pt-BR")} pontos estimados`;

  function changeField(field: EquipmentField, value: string) {
    setEquipment((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    if (!registration || !event.currentTarget.files?.length) return;
    const files = Array.from(event.currentTarget.files);
    event.currentTarget.value = "";
    const message = validatePhotos([...photos.map(({ file }) => file), ...files], registration.photo_rules);
    setPhotoSelectionError(message);
    if (message) return;

    const additions = files.map((file) => {
      const preview = URL.createObjectURL(file);
      previewUrls.current.add(preview);
      return { file, preview };
    });
    setPhotos((current) => [...current, ...additions]);
    setErrors((current) => ({ ...current, photos: undefined }));
  }

  function removePhoto(preview: string) {
    URL.revokeObjectURL(preview);
    previewUrls.current.delete(preview);
    setPhotos((current) => current.filter((photo) => photo.preview !== preview));
    setErrors((current) => ({ ...current, photos: undefined }));
    setPhotoSelectionError("");
  }

  function viewStep(index: number, focus: string = "donation-step-title") {
    setFormError("");
    focusTarget.current = focus;
    setStep(index);
  }

  function showErrors(nextErrors: FieldErrors, throughStep = REVIEW_STEP) {
    const invalidStep = STEPS.findIndex(
      ({ fields }, index) => index <= throughStep && fields.some((field) => nextErrors[field]),
    );
    if (invalidStep < 0) return false;

    setErrors(nextErrors);
    viewStep(invalidStep, STEPS[invalidStep].fields.find((field) => nextErrors[field]));
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!registration || submitting) return;

    setFormError("");
    const nextErrors: FieldErrors = {
      category: !selectedCategory
        ? "Selecione uma categoria."
        : selectedCategory.estimated_points === null
          ? "Esta categoria está temporariamente indisponível para doação."
          : undefined,
      description: equipment.description.trim() ? undefined : "Descreva o equipamento.",
      reported_defect: equipment.reported_defect.trim() ? undefined : "Informe o defeito ou escreva “Sem defeito aparente”.",
      photos: validatePhotos(photos.map(({ file }) => file), registration.photo_rules) || errors.photos,
      terms_accepted: termsAccepted ? undefined : "Aceite o termo de doação para continuar.",
    };
    if (showErrors(nextErrors, step)) return;

    if (step < REVIEW_STEP) {
      setErrors({});
      viewStep(step + 1);
      return;
    }

    const formData = new FormData();
    formData.set("category", equipment.category);
    formData.set("description", equipment.description.trim());
    formData.set("reported_defect", equipment.reported_defect.trim());
    formData.set("terms_accepted", "true");
    formData.set("terms_version", registration.terms.version);
    for (const { file } of photos) formData.append("photos", file);

    setSubmitting(true);
    try {
      const result = await apiFetch<Donation>("/api/donations/", { method: "POST", body: formData });
      previewUrls.current.forEach((preview) => URL.revokeObjectURL(preview));
      previewUrls.current.clear();
      setPhotos([]);
      focusTarget.current = "donation-confirmation";
      setDonation(result);
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        router.replace("/login/");
      } else if (error instanceof ApiError && error.status === 400 && error.body) {
        const body = error.body;
        const termError = errorMessage(body.terms_version);
        const handled = showErrors({
          category: errorMessage(body.category),
          description: errorMessage(body.description),
          reported_defect: errorMessage(body.reported_defect),
          photos: errorMessage(body.photos),
          terms_accepted: termError || errorMessage(body.terms_accepted),
        });
        if (!handled) {
          setFormError(errorMessage(body.non_field_errors || body.detail) || "Revise os dados da doação.");
        }
        if (termError) {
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

  if (registration && donation) {
    return (
      <main className="container-page flex-1 py-10 sm:py-16">
        <div className="mx-auto max-w-2xl space-y-5">
          <section className="border border-lime bg-lime-soft p-5 sm:p-9" aria-labelledby="donation-confirmation">
            <StatusPill status={donation.status_label} />
            <h1 id="donation-confirmation" tabIndex={-1} className="display mt-4 text-4xl sm:text-5xl">
              Doação nº {donation.id} cadastrada
            </h1>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href={`${DONATIONS_URL}${donation.id}/`} variant="dark">Ver detalhes da doação</ButtonLink>
              <ButtonLink href={DONATIONS_URL} variant="outline">Minhas doações</ButtonLink>
            </div>
          </section>
          <DeliveryInstructions text={registration.delivery_instructions} />
          <section className="card-white p-4 sm:px-5">
            <h2 className="font-medium">Fotos enviadas</h2>
            <ul className="mt-2 flex flex-wrap gap-4">
              {donation.photos.map((photo, index) => (
                <li key={photo.id}>
                  <a href={photo.url} className="text-sm font-medium underline decoration-lime-dark underline-offset-4">
                    Foto {index + 1}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1">
      <div className="tech-grid border-b border-ink-line bg-ink pb-7 pt-7 text-bone sm:pb-10 sm:pt-9">
        <div className="container-page">
          <Link href={DONATIONS_URL} className="inline-flex min-h-11 items-center font-mono text-xs text-mist underline-offset-4 hover:underline">
            <span aria-hidden="true">← </span>Minhas doações
          </Link>
          <PageTitle title="Doar equipamento" className="mt-4" dark />
          {registration && (
            <ol aria-label="Etapas do cadastro" className="mt-7 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              {STEPS.map(({ title }, index) => (
                <li
                  key={title}
                  aria-current={index === step ? "step" : undefined}
                  className={cn("min-w-0 border-t-2 pt-2 sm:pt-3", index <= step ? "border-lime" : "border-ink-line")}
                >
                  {index < step ? (
                    <button
                      type="button"
                      onClick={() => viewStep(index)}
                      disabled={submitting}
                      className="inline-flex min-h-11 items-center text-left text-sm text-bone underline-offset-4 hover:underline disabled:opacity-60"
                    >
                      {index + 1}. {title}
                    </button>
                  ) : (
                    <span className={cn("text-sm", index === step ? "font-medium text-lime" : "text-mist")}>
                      {index + 1}. {title}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {!registration && (
        <div className="container-page py-8">
          {loadError ? (
            <Notice tone="error" role="alert">Não foi possível carregar o formulário. Recarregue a página para tentar novamente.</Notice>
          ) : (
            <Loading>Carregando formulário…</Loading>
          )}
        </div>
      )}

      {registration && (
        <div className="container-page grid gap-6 py-6 sm:py-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-8">
          <form onSubmit={handleSubmit} className="min-w-0" noValidate>
            <fieldset disabled={submitting} className="card-white min-w-0 px-4 py-6 sm:px-7">
              <h2 id="donation-step-title" tabIndex={-1} className="display text-3xl sm:text-4xl">{STEPS[step].title}</h2>

              {step === 0 && (
                <div className="mt-6 space-y-5">
                  <div>
                    <label htmlFor="category" className="label">Categoria</label>
                    <select
                      id="category"
                      className="input min-w-0"
                      value={equipment.category}
                      onChange={(event) => changeField("category", event.target.value)}
                      aria-invalid={Boolean(errors.category)}
                      aria-describedby={errors.category ? "category-error" : undefined}
                      required
                    >
                      <option value="">Selecione uma categoria</option>
                      {registration.categories.map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                    <FieldError field="category" message={errors.category} />
                  </div>
                  <div>
                    <label htmlFor="description" className="label">Descrição do equipamento</label>
                    <textarea
                      id="description"
                      value={equipment.description}
                      onChange={(event) => changeField("description", event.target.value)}
                      className="input h-auto min-w-0 resize-y py-3"
                      rows={4}
                      maxLength={TEXT_LIMIT}
                      placeholder="Inclua a marca e o modelo, se souber."
                      aria-invalid={Boolean(errors.description)}
                      aria-describedby={errors.description ? "description-error" : undefined}
                      required
                    />
                    <FieldError field="description" message={errors.description} />
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="mt-6 space-y-6">
                  <div>
                    <label htmlFor="reported_defect" className="label">Defeito relatado</label>
                    <p id="defect-help" className="mb-2 text-sm text-slate">Se não identificou defeitos, informe “Sem defeito aparente”.</p>
                    <textarea
                      id="reported_defect"
                      value={equipment.reported_defect}
                      onChange={(event) => changeField("reported_defect", event.target.value)}
                      className="input h-auto min-w-0 resize-y py-3"
                      rows={3}
                      maxLength={TEXT_LIMIT}
                      aria-invalid={Boolean(errors.reported_defect)}
                      aria-describedby={errors.reported_defect ? "defect-help reported_defect-error" : "defect-help"}
                      required
                    />
                    <FieldError field="reported_defect" message={errors.reported_defect} />
                  </div>
                  <PhotoPicker
                    photos={photos}
                    rules={registration.photo_rules}
                    error={photoSelectionError || errors.photos}
                    onChange={addPhotos}
                    onRemove={removePhoto}
                  />
                </div>
              )}

              {step === 2 && (
                <div className="mt-6 space-y-4">
                  <section className="dashed-box bg-lime-soft p-4">
                    <h3 className="font-mono text-xs text-lime-dark">Estimativa preliminar</h3>
                    <p className="display mt-2 text-3xl">{estimateText}</p>
                    <p className="mt-2 text-sm text-slate">Os pontos finais serão definidos após a triagem do equipamento.</p>
                  </section>
                  <DeliveryInstructions text={registration.delivery_instructions} />
                  <section className="card p-4">
                    <h3 className="font-medium">Termo de doação</h3>
                    <p className="mt-1 font-mono text-xs text-slate">Versão {registration.terms.version}</p>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{registration.terms.text}</p>
                    <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-medium">
                      <input
                        id="terms_accepted"
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(event) => {
                          setTermsAccepted(event.target.checked);
                          setErrors((current) => ({ ...current, terms_accepted: undefined }));
                        }}
                        aria-invalid={Boolean(errors.terms_accepted)}
                        aria-describedby={errors.terms_accepted ? "terms_accepted-error" : undefined}
                        className="size-5 shrink-0 accent-ink"
                        required
                      />
                      Li e aceito o termo de doação.
                    </label>
                    <FieldError field="terms_accepted" message={errors.terms_accepted} />
                  </section>
                </div>
              )}

              {step === REVIEW_STEP && (
                <dl className="mt-5 grid gap-x-5 text-sm sm:grid-cols-2">
                  {[
                    ["Categoria", selectedCategory?.name],
                    ["Estimativa preliminar", estimateText],
                    ["Descrição do equipamento", equipment.description.trim()],
                    ["Defeito relatado", equipment.reported_defect.trim()],
                    ["Fotos selecionadas", photos.map(({ file }) => file.name).join("\n")],
                    ["Termo de doação", `Aceito · versão ${registration.terms.version}`],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 border-t border-line py-3">
                      <dt className="font-mono text-xs text-slate">{label}</dt>
                      <dd className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {formError && <Notice tone="error" role="alert" className="mt-4">{formError}</Notice>}
              <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-line pt-5">
                {step > 0 && (
                  <Button type="button" variant="outline" onClick={() => viewStep(step - 1)}>
                    Voltar
                  </Button>
                )}
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Registrando doação…" : step === REVIEW_STEP ? "Confirmar doação" : "Continuar"}
                </Button>
              </div>
              {submitting && (
                <p role="status" className="mt-3 text-right text-sm text-slate">
                  Enviando as fotos e registrando a doação…
                </p>
              )}
            </fieldset>
          </form>

          <aside className="hidden min-w-0 self-start bg-ink p-6 text-bone lg:block">
            <h2 className="font-display text-2xl font-bold">Resumo da doação</h2>
            {selectedCategory ? (
              <>
                <p className="mt-3 break-words">{selectedCategory.name}</p>
                <p className="mt-1 line-clamp-2 text-sm text-mist [overflow-wrap:anywhere]">{equipment.description.trim()}</p>
                {estimateText && step < 2 && (
                  <div className="mt-4 border border-dashed border-mist p-4">
                    <p className="display text-3xl text-lime">{estimateText}</p>
                    <p className="mt-2 text-sm text-mist">Os pontos finais serão definidos após a triagem.</p>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-mist">Selecione a categoria para ver a estimativa.</p>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
