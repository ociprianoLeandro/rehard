"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PhotoPicker, validatePhotos, type PhotoRules, type SelectedPhoto } from "@/components/photo-picker";
import { Button, Notice, StatusPill } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDonationDate } from "@/lib/donations";
import {
  LEVELS,
  destinationFor,
  formatMoney,
  type Category,
  type Level,
  type Photo,
  type TriageDonation,
  type TriageItem,
} from "@/lib/triage";

type TaskTarget = "transition" | "report" | "new-item" | number;
export type Feedback = { kind: "error" | "success"; text: string; target: TaskTarget } | null;

export function TaskFeedback({ feedback, target, className }: {
  feedback: Feedback;
  target: TaskTarget;
  className?: string;
}) {
  if (!feedback || feedback.target !== target) return null;
  return (
    <Notice tone={feedback.kind} role={feedback.kind === "error" ? "alert" : "status"} className={className}>
      {feedback.text}
    </Notice>
  );
}

const ITEM_PHOTO_RULES: PhotoRules = {
  extensions: [".jpg", ".jpeg", ".png", ".webp"],
  max_count: 5,
  max_size_bytes: 5 * 1024 * 1024,
};

export function PhotoLinks({ photos, label }: { photos: Photo[]; label: string }) {
  if (!photos.length) return <p className="mt-3 text-sm text-slate">Nenhuma foto.</p>;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <a href={photo.url} download className="block overflow-hidden rounded-lg border border-line bg-paper-2 text-xs transition-colors hover:border-lime-dark">
            <Image src={photo.url} unoptimized width={104} height={72} alt="" className="h-[4.5rem] w-[6.5rem] object-cover" />
            <span className="flex min-h-8 items-center justify-between gap-3 px-2">
              {label} {index + 1} <span aria-hidden="true" className="text-lime-dark">↓</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ReportForm({ donation, run, busy, feedback }: {
  donation: TriageDonation;
  run: Runner;
  busy: boolean;
  feedback: Feedback;
}) {
  const report = donation.technical_report;
  const [description, setDescription] = useState(report?.description ?? "");
  const [parts, setParts] = useState(report?.recycled_parts_notes ?? "");

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(
      () => apiFetch<TriageDonation>(`/api/laboratory/donations/${donation.id}/report/`, {
        method: "PUT",
        body: { description, recycled_parts_notes: parts },
      }),
      "Laudo salvo.",
      "report",
    );
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <div>
        <label htmlFor="report-description" className="label">Laudo técnico do equipamento</label>
        <textarea id="report-description" className="input min-h-32" required maxLength={5000}
          value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div>
        <label htmlFor="report-parts" className="label">Partes enviadas à reciclagem (opcional)</label>
        <textarea id="report-parts" className="input min-h-20" maxLength={5000}
          placeholder="Ex.: gabinete, cabos e placa-mãe sem conserto."
          value={parts} onChange={(e) => setParts(e.target.value)} />
      </div>
      <Button type="submit" variant="dark" disabled={busy}>{report ? "Atualizar laudo" : "Salvar laudo"}</Button>
      <TaskFeedback feedback={feedback} target="report" />
    </form>
  );
}

function LevelSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: Level) => void }) {
  return (
    <select id={id} className="input" required value={value} onChange={(e) => onChange(e.target.value as Level)}>
      <option value="" disabled>Selecione o nível</option>
      {LEVELS.map((level) => (
        <option key={level.value} value={level.value}>{level.label} → {level.destination}</option>
      ))}
    </select>
  );
}

export function NewItemForm({ donation, categories, run, busy, feedback }: {
  donation: TriageDonation;
  categories: Category[];
  run: Runner;
  busy: boolean;
  feedback: Feedback;
}) {
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [level, setLevel] = useState<Level | "">("");
  const [wipeNotes, setWipeNotes] = useState("");
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photoError, setPhotoError] = useState("");
  const activePreviews = useRef(new Set<string>());
  const selected = categories.find((c) => String(c.id) === category);

  useEffect(() => {
    const previews = activePreviews.current;
    return () => previews.forEach((preview) => URL.revokeObjectURL(preview));
  }, []);

  function addPhotos(files: File[]) {
    const error = validatePhotos([...photos.map(({ file }) => file), ...files], ITEM_PHOTO_RULES);
    setPhotoError(error);
    if (error) return;
    const added = files.map((file) => {
      const preview = URL.createObjectURL(file);
      activePreviews.current.add(preview);
      return { file, preview };
    });
    setPhotos([...photos, ...added]);
  }

  function removePhoto(preview: string) {
    URL.revokeObjectURL(preview);
    activePreviews.current.delete(preview);
    setPhotos(photos.filter((photo) => photo.preview !== preview));
    setPhotoError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const error = validatePhotos(photos.map(({ file }) => file), ITEM_PHOTO_RULES);
    setPhotoError(error);
    if (error) return;
    const data = new FormData();
    data.append("category", category);
    data.append("description", description);
    data.append("condition_level", level);
    if (selected?.requires_data_wipe && wipeNotes.trim()) data.append("data_wipe_notes", wipeNotes);
    for (const { file } of photos) data.append("photos", file);
    const ok = await run(
      () => apiFetch<TriageDonation>(`/api/laboratory/donations/${donation.id}/items/`, { method: "POST", body: data }),
      "Item registrado.",
      "new-item",
    );
    if (ok) {
      activePreviews.current.forEach((preview) => URL.revokeObjectURL(preview));
      activePreviews.current.clear();
      setCategory("");
      setDescription("");
      setLevel("");
      setWipeNotes("");
      setPhotos([]);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 grid gap-4 rounded-lg border border-line bg-paper-2 p-4 sm:grid-cols-2">
      <h3 className="font-semibold sm:col-span-2">Registrar item aproveitável</h3>
      <div>
        <label htmlFor="item-category" className="label">Categoria</label>
        <select id="item-category" className="input" required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Selecione</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="item-level" className="label">Nível de conservação</label>
        <LevelSelect id="item-level" value={level} onChange={setLevel} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="item-description" className="label">Descrição</label>
        <textarea id="item-description" className="input min-h-20" required maxLength={2000}
          value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="min-w-0 sm:col-span-2">
        <PhotoPicker id="item-photos" label="Fotos do item" photos={photos} rules={ITEM_PHOTO_RULES} disabled={busy}
          error={photoError} onAdd={addPhotos} onRemove={removePhoto} />
      </div>
      {selected?.requires_data_wipe && (
        <div className="sm:col-span-2">
          <label htmlFor="item-wipe" className="label">Apagamento seguro de dados</label>
          <input id="item-wipe" className="input" maxLength={255} placeholder="Método usado, se já realizado"
            value={wipeNotes} onChange={(e) => setWipeNotes(e.target.value)} />
          <p className="mt-1 text-xs text-slate">Obrigatório antes de concluir a triagem se o item for nível D.</p>
        </div>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={busy}>Adicionar item</Button>
        <TaskFeedback feedback={feedback} target="new-item" className="mt-3" />
      </div>
    </form>
  );
}

export function ItemCard({ donation, item, editable, run, busy, feedback }: {
  donation: TriageDonation;
  item: TriageItem;
  editable: boolean;
  run: Runner;
  busy: boolean;
  feedback: Feedback;
}) {
  const [editing, setEditing] = useState(false);
  const [level, setLevel] = useState<Level>(item.condition_level);
  const [description, setDescription] = useState(item.description);
  const [wipeNotes, setWipeNotes] = useState("");
  const needsWipe = item.requires_data_wipe && !item.data_wiped_at;

  async function save(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, string> = { condition_level: level, description };
    if (wipeNotes) body.data_wipe_notes = wipeNotes;
    const ok = await run(
      () => apiFetch<TriageItem>(`/api/laboratory/donations/${donation.id}/items/${item.id}/`, { method: "PATCH", body }),
      "Item atualizado.",
      item.id,
    );
    if (ok) setEditing(false);
  }

  return (
    <li className="rounded-lg border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">#{item.id} · {item.category_name}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm wrap-anywhere">{item.description}</p>
        </div>
        <StatusPill status={item.status_label} />
      </div>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="font-mono text-xs text-slate">Nível</dt><dd>{item.condition_level_label}</dd></div>
        <div><dt className="font-mono text-xs text-slate">Destino</dt><dd>{item.status === "IDENTIFIED" ? destinationFor(item.condition_level) : item.status_label}</dd></div>
        <div><dt className="font-mono text-xs text-slate">Preço sugerido</dt><dd>{formatMoney(item.suggested_price)}</dd></div>
        {item.requires_data_wipe && (
          <div className="sm:col-span-3">
            <dt className="font-mono text-xs text-slate">Apagamento de dados</dt>
            <dd className={needsWipe ? "text-red-800" : undefined}>
              {item.data_wiped_at ? `${formatDonationDate(item.data_wiped_at, true)} · ${item.data_wipe_notes}` : "Não registrado"}
            </dd>
          </div>
        )}
      </dl>
      <PhotoLinks photos={item.photos} label="Foto" />

      {editable && !editing && (
        <Button variant="ghost" size="sm" className="mt-3 px-0 underline" onClick={() => setEditing(true)}>Corrigir item</Button>
      )}
      {editable && editing && (
        <form onSubmit={save} className="mt-4 space-y-3 border-t border-line pt-4">
          <div>
            <label htmlFor={`level-${item.id}`} className="label">Nível de conservação</label>
            <LevelSelect id={`level-${item.id}`} value={level} onChange={setLevel} />
          </div>
          <div>
            <label htmlFor={`desc-${item.id}`} className="label">Descrição</label>
            <textarea id={`desc-${item.id}`} className="input min-h-20" required maxLength={2000}
              value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {needsWipe && (
            <div>
              <label htmlFor={`wipe-${item.id}`} className="label">Apagamento seguro de dados</label>
              <input id={`wipe-${item.id}`} className="input" maxLength={255} placeholder="Método usado"
                value={wipeNotes} onChange={(e) => setWipeNotes(e.target.value)} />
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="dark" size="sm" disabled={busy}>Salvar</Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancelar</Button>
          </div>
        </form>
      )}
      <TaskFeedback feedback={feedback} target={item.id} className="mt-3" />
    </li>
  );
}

export type Runner = (
  request: () => Promise<TriageDonation | TriageItem>,
  success: string,
  target?: TaskTarget,
) => Promise<boolean>;
