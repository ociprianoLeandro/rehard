"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./ui";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Voltar",
  variant = "lime",
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "lime";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-surface border border-line bg-white p-5 text-ink shadow-xl backdrop:bg-ink/55 sm:p-7"
    >
      <h2 id={titleId} className="section-title">{title}</h2>
      <div id={descriptionId} className="mt-3 leading-relaxed text-slate">{description}</div>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button autoFocus variant="outline" onClick={onCancel}>{cancelLabel}</Button>
        <Button variant={variant} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}
