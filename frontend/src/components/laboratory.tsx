import Link from "next/link";
import type { ReactNode } from "react";

export function LaboratoryHeading({ title, description, back, action }: {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="mb-3 inline-flex min-h-8 items-center gap-2 text-sm font-medium text-lime-dark hover:underline">
            <span aria-hidden="true">←</span>{back.label}
          </Link>
        ) : (
          <p className="mb-2 text-sm font-medium text-lime-dark">Equipe técnica</p>
        )}
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate sm:text-base">{description}</p>}
      </div>
      {action}
    </header>
  );
}
