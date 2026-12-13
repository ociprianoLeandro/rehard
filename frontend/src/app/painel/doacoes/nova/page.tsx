"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { PhotoPicker, validatePhotos, type PhotoRules, type SelectedPhoto } from "@/components/photo-picker";
import { Button, ButtonLink, Loading, Notice, PageTitle, StatusPill, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";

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

type EquipmentField = "category" | "description" | "reported_defect" | "declared_condition";
type Field = EquipmentField | "photos" | "terms_accepted";
type FieldErrors = Partial<Record<Field, string>>;

const REGISTRATION_URL = "/api/donations/registration/";
const DONATIONS_URL = "/painel/doacoes/";
const TEXT_LIMIT = 2000;
const CONDITION_LIMIT = 255;
const NO_APPARENT_DEFECT = "Sem defeito aparente";
const STEPS = [
  { title: "Equipamento", fields: ["category", "description"], help: "Identifique o equipamento que você pretende entregar." },
  { title: "Defeito e fotos", fields: ["reported_defect", "declared_condition", "photos"], help: "Descreva o estado do equipamento e mostre os detalhes nas fotos." },
  { title: "Estimativa e termo", fields: ["terms_accepted"], help: "Confira a estimativa, as orientações de entrega e o termo de doação." },
  { title: "Revisão", fields: [], help: "Confira os dados antes de registrar a doação." },
] as const satisfies ReadonlyArray<{ title: string; fields: readonly Field[]; help: string }>;
const REVIEW_STEP = STEPS.length - 1;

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

function DeliveryInstructions({ text, heading: Heading = "h3" }: { text: string; heading?: "h2" | "h3" }) {
  return (
    <section className="card-white px-4 py-4 sm:px-5">
      <Heading className="font-semibold">Entrega em João Pessoa</Heading>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate [overflow-wrap:anywhere]">{text}</p>
    </section>
  );
}

export default function NovaDoacaoPage() {
  const router = useRouter();
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const [equipment, setEquipment] = useState<Record<EquipmentField, string>>({
    category: "",
    description: "",
    reported_defect: "",
    declared_condition: "",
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
  }, [attempt, router]);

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

  function addPhotos(files: File[]) {
    if (!registration || submitting) return;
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
      declared_condition: equipment.declared_condition.trim().length > CONDITION_LIMIT ? `Limite a condição a ${CONDITION_LIMIT} caracteres.` : undefined,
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
    if (equipment.declared_condition.trim()) formData.set("declared_condition", equipment.declared_condition.trim());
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
          declared_condition: errorMessage(body.declared_condition),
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
      <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-3xl space-y-5">
          <section className="rounded-surface border border-line bg-lime-soft p-5 sm:p-8" aria-labelledby="donation-confirmation">
            <StatusPill status={donation.status_label} />
            <h1 id="donation-confirmation" tabIndex={-1} className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Doação nº {donation.id} cadastrada
            </h1>
            <p className="mt-2 text-sm leading-relaxed">Guarde o número da doação e confira abaixo como entregar o equipamento.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href={`${DONATIONS_URL}${donation.id}/`} variant="dark">Ver detalhes da doação</ButtonLink>
              <ButtonLink href={DONATIONS_URL} variant="outline">Minhas doações</ButtonLink>
            </div>
          </section>
          <DeliveryInstructions text={registration.delivery_instructions} heading="h2" />
          <section className="card-white p-4 sm:px-5">
            <h2 className="font-medium">Fotos enviadas</h2>
            <ul className="mt-2 flex flex-wrap gap-4">
              {donation.photos.map((photo, index) => (
                <li key={photo.id}>
                  <a href={photo.url} download className="link-underline inline-flex min-h-10 items-center text-sm font-medium">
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
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-7 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="border-b border-line pb-4 sm:pb-6">
          <Link href={DONATIONS_URL} className="link-underline mb-3 inline-flex min-h-8 items-center gap-2 text-sm font-medium text-slate hover:text-ink">
            <span aria-hidden="true">←</span> Minhas doações
          </Link>
          <PageTitle title="Doar equipamento" size="md" />
        </header>

        {!registration && (
          <div className="py-6">
            {loadError ? (
              <>
                <Notice tone="error" role="alert">Não foi possível carregar o formulário.</Notice>
                <Button className="mt-4" variant="outline" onClick={() => {
                  setLoadError(false);
                  setAttempt((current) => current + 1);
                }}>Tentar novamente</Button>
              </>
            ) : (
              <Loading skeleton>Carregando formulário…</Loading>
            )}
          </div>
        )}

        {registration && (
          <div className="mt-4 grid min-w-0 gap-4 sm:mt-6 md:grid-cols-[minmax(11rem,0.34fr)_minmax(0,1fr)] md:gap-6">
            <div className="md:self-start">
              <p className="text-sm font-medium text-slate">Etapa {step + 1} de {STEPS.length}</p>
              <ol aria-label="Etapas do cadastro" className="mt-2 grid grid-cols-4 gap-2 md:grid-cols-1">
                {STEPS.map(({ title }, index) => {
                  const label = (
                    <>
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold tabular-nums" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="sr-only md:not-sr-only">{title}</span>
                    </>
                  );

                  const stepClass = cn(
                    "flex min-h-11 w-full items-center justify-center gap-2 rounded-control px-2 py-1 text-sm md:justify-start md:px-3",
                    index === step ? "bg-ink font-semibold text-bone" : index < step ? "bg-lime-soft text-lime-dark" : "bg-white text-slate",
                  );

                  return (
                    <li key={title} aria-current={index === step ? "step" : undefined}>
                      {index < step ? (
                        <button type="button" onClick={() => viewStep(index)} disabled={submitting} className={cn(stepClass, "hover:underline disabled:opacity-60")}>{label}</button>
                      ) : (
                        <span className={stepClass}>{label}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            <form onSubmit={handleSubmit} className="min-w-0" noValidate>
              <fieldset disabled={submitting} className="card-white min-w-0 p-4 sm:p-6">
                <h2 id="donation-step-title" tabIndex={-1} className="text-xl font-semibold tracking-tight sm:text-2xl">{STEPS[step].title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate">{STEPS[step].help}</p>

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
                      {estimateText && (
                        <p className="mt-2 text-sm text-lime-dark" aria-live="polite">
                          {estimateText}. O valor final é definido na triagem.
                        </p>
                      )}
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
                      <p id="defect-help" className="mb-2 text-sm text-slate">Informe o que acontece ao ligar ou usar o equipamento.</p>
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
                      <button
                        type="button"
                        className="link-underline mt-1 inline-flex min-h-10 items-center text-sm font-semibold"
                        onClick={() => changeField("reported_defect", NO_APPARENT_DEFECT)}
                      >
                        Informar que não há defeito aparente
                      </button>
                    </div>
                    <div>
                      <label htmlFor="declared_condition" className="label flex flex-wrap items-baseline gap-x-2">
                        Condição declarada <span className="text-xs font-medium text-slate">Opcional</span>
                      </label>
                      <input
                        id="declared_condition"
                        className="input"
                        value={equipment.declared_condition}
                        onChange={(event) => changeField("declared_condition", event.target.value)}
                        maxLength={CONDITION_LIMIT}
                        placeholder="Ex. marcas na carcaça, sem riscos na tela"
                        aria-invalid={Boolean(errors.declared_condition)}
                        aria-describedby={errors.declared_condition ? "declared_condition-error" : undefined}
                      />
                      <FieldError field="declared_condition" message={errors.declared_condition} />
                    </div>
                    <PhotoPicker
                      id="photos"
                      label="Fotografias do equipamento"
                      photos={photos}
                      rules={registration.photo_rules}
                      error={photoSelectionError || errors.photos}
                      disabled={submitting}
                      onAdd={addPhotos}
                      onRemove={removePhoto}
                    />
                  </div>
                )}

                {step === 2 && (
                  <div className="mt-6 space-y-4">
                    <section className="rounded-lg bg-lime-soft p-4">
                      <h3 className="text-sm font-medium text-lime-dark">Estimativa preliminar</h3>
                      <p className="mt-1 text-xl font-semibold tracking-tight">{estimateText}</p>
                      <p className="mt-2 text-sm text-slate">Os pontos finais serão definidos após a triagem do equipamento.</p>
                    </section>
                    <DeliveryInstructions text={registration.delivery_instructions} />
                    <section className="card p-4">
                      <h3 className="font-semibold">Termo de doação</h3>
                      <p className="mt-1 font-mono text-xs text-slate">Versão {registration.terms.version}</p>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{registration.terms.text}</p>
                      <label className="mt-4 flex min-h-10 cursor-pointer items-center gap-3 text-sm font-medium">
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
                          className="mt-0.5 size-4 shrink-0 accent-ink"
                          required
                        />
                        Li e aceito o termo de doação.
                      </label>
                      <FieldError field="terms_accepted" message={errors.terms_accepted} />
                    </section>
                  </div>
                )}

                {step === REVIEW_STEP && (
                  <>
                    <dl className="mt-5 grid gap-x-5 text-sm sm:grid-cols-2">
                      {[
                        ["Categoria", selectedCategory?.name],
                        ["Estimativa preliminar", estimateText],
                        ["Descrição do equipamento", equipment.description.trim()],
                        ["Defeito relatado", equipment.reported_defect.trim()],
                        ["Condição declarada", equipment.declared_condition.trim() || "Não informada"],
                        ["Termo de doação", `Aceito · versão ${registration.terms.version}`],
                      ].map(([label, value]) => (
                        <div key={label} className="min-w-0 border-t border-line py-3">
                          <dt className="text-sm text-slate">{label}</dt>
                          <dd className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <section className="mt-3 border-t border-line pt-4" aria-labelledby="review-photos">
                      <h3 id="review-photos" className="text-sm font-semibold">Fotos selecionadas</h3>
                      <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {photos.map(({ file, preview }) => (
                          <li key={preview} className="min-w-0">
                            <Image src={preview} alt="" width={160} height={100} unoptimized className="aspect-[8/5] w-full rounded-control bg-paper object-cover" />
                            <p className="mt-1 break-all text-xs text-slate">{file.name}</p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  </>
                )}

                {formError && <Notice tone="error" role="alert" className="mt-4">{formError}</Notice>}
                <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-line pt-4">
                  {step > 0 && (
                    <Button type="button" variant="outline" onClick={() => viewStep(step - 1)}>
                      Voltar
                    </Button>
                  )}
                  <Button type="submit" className="min-w-28 grow sm:grow-0" disabled={submitting}>
                    {submitting ? "Registrando doação…" : step === REVIEW_STEP ? "Confirmar doação" : "Continuar"}
                  </Button>
                </div>
                {submitting && (
                  <Loading className="mt-3 justify-end">Enviando as fotos e registrando a doação…</Loading>
                )}
              </fieldset>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
