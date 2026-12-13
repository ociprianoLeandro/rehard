import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function Logo({ className, href = "/", dark = false }: { className?: string; href?: string; dark?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex w-fit shrink-0 items-center gap-2.5 rounded-control font-bold leading-none", dark ? "text-bone" : "text-ink", className)}>
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-control bg-ink text-action ring-1 ring-inset ring-action/35">
        <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="size-6">
          <path d="M6 13a8 8 0 0 1 13.8-5.2L22 10m0-5v5h-5M22 15a8 8 0 0 1-13.8 5.2L6 18m0 5v-5h5" />
        </svg>
      </span>
      <span className="font-display text-[1.5rem] tracking-[-0.065em]">reHard</span>
    </Link>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}

const titleSizes = {
  md: "text-[1.875rem] sm:text-[2.25rem]",
  lg: "text-[2.125rem] sm:text-[2.75rem]",
  xl: "text-4xl sm:text-5xl lg:text-[3.5rem]",
};

export function PageTitle({
  eyebrow,
  title,
  dark = false,
  size = "lg",
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  dark?: boolean;
  size?: keyof typeof titleSizes;
  className?: string;
}) {
  return (
    <div className={className}>
      {eyebrow && <Eyebrow className={cn("mb-2", dark && "text-mist")}>{eyebrow}</Eyebrow>}
      <h1 className={cn("display wrap-anywhere", titleSizes[size], dark ? "text-bone" : "text-ink")}>{title}</h1>
    </div>
  );
}

const statusColors: Record<string, string> = {
  Cadastrada: "border-slate/45 bg-paper-2 text-slate",
  Recebida: "border-sky-300 bg-sky-50 text-sky-900",
  "Em triagem": "border-amber-300 bg-amber-50 text-amber-900",
  Concluída: "border-lime bg-lime-soft text-lime-dark",
  Reciclada: "border-slate/45 bg-paper-2 text-slate",
  Cancelada: "border-red-300 bg-red-50 text-red-800",
  "Aguardando pagamento": "border-amber-300 bg-amber-50 text-amber-900",
  Pago: "border-lime bg-lime-soft text-lime-dark",
  Expirado: "border-slate/45 bg-paper-2 text-slate",
  Cancelado: "border-red-300 bg-red-50 text-red-800",
  Identificado: "border-sky-300 bg-sky-50 text-sky-900",
  "Em reparo": "border-amber-300 bg-amber-50 text-amber-900",
  "Em estoque": "border-lime bg-lime-soft text-lime-dark",
  "No catálogo": "border-lime-dark bg-lime text-ink",
  Reservado: "border-amber-300 bg-amber-50 text-amber-900",
  Vendido: "border-ink bg-ink text-bone",
  Reciclado: "border-slate/45 bg-paper-2 text-slate",
};

export function StatusPill({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn(
      "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold leading-4",
      statusColors[status] ?? "border-line bg-paper-2 text-ink",
      className,
    )}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}

const buttonStyles = {
  lime: "border border-ink/20 bg-action text-ink hover:bg-action-hover",
  dark: "bg-ink text-bone hover:bg-ink-2",
  outline: "border border-control-line bg-white text-ink hover:border-lime-dark hover:bg-lime-soft",
  "outline-dark": "border border-mist/65 text-bone hover:border-bone hover:bg-ink-line focus-visible:outline-action",
  ghost: "text-ink hover:bg-ink/5",
  danger: "border border-red-700 bg-red-50 text-red-800 hover:bg-red-700 hover:text-white",
};

const buttonSizes = {
  sm: "min-h-11 px-3 text-sm",
  md: "min-h-11 px-4 text-sm sm:px-5",
  lg: "min-h-13 px-5 text-base sm:px-6",
};

type ButtonAppearance = {
  variant?: keyof typeof buttonStyles;
  size?: keyof typeof buttonSizes;
  className?: string;
};

function buttonClass({ variant = "lime", size = "md", className }: ButtonAppearance) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-control py-2 text-center font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
    buttonStyles[variant], buttonSizes[size], className,
  );
}

export function Button({
  variant, size, className, type = "button", ...props
}: Omit<ComponentProps<"button">, "className"> & ButtonAppearance) {
  return <button type={type} className={buttonClass({ variant, size, className })} {...props} />;
}

export function ButtonLink({
  variant, size, className, ...props
}: Omit<ComponentProps<typeof Link>, "className"> & ButtonAppearance) {
  return <Link className={buttonClass({ variant, size, className })} {...props} />;
}

type PageControl = string | (() => void) | null;

export function Pagination({
  label,
  previous = null,
  next = null,
  children,
  className,
}: {
  label: string;
  previous?: PageControl;
  next?: PageControl;
  children?: ReactNode;
  className?: string;
}) {
  const controls = [
    { caption: "Anterior", destination: previous, rel: "prev" },
    { caption: "Próxima", destination: next, rel: "next" },
  ];

  return (
    <nav aria-label={label} className={cn("flex flex-wrap items-center gap-3", className)}>
      {children && <div className="basis-full text-sm text-slate sm:mr-auto sm:basis-auto">{children}</div>}
      {controls.map(({ caption, destination, rel }) => typeof destination === "string" ? (
        <ButtonLink key={rel} href={destination} rel={rel} size="sm" variant="outline">{caption}</ButtonLink>
      ) : (
        <Button key={rel} onClick={destination ?? undefined} disabled={!destination} size="sm" variant="outline">{caption}</Button>
      ))}
    </nav>
  );
}

export function PageHero({
  eyebrow,
  title,
  description,
  back,
  actions,
  children,
  size = "lg",
  dark = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
  size?: keyof typeof titleSizes;
  dark?: boolean;
}) {
  return (
    <section className={cn("border-b", dark ? "focus-on-dark border-ink-line bg-ink text-bone" : "border-line bg-paper-2 text-ink")}>
      <div className="container-page py-7 sm:py-9">
        {back && (
          <Link href={back.href} className={cn("mb-4 inline-flex min-h-8 items-center gap-2 text-sm font-bold transition-colors", dark ? "text-mist hover:text-lime" : "text-slate hover:text-ink")}>
            <span aria-hidden="true">←</span> {back.label}
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0 max-w-3xl">
            <PageTitle dark={dark} eyebrow={eyebrow} title={title} size={size} />
            {description && <div className={cn("mt-3 max-w-2xl leading-relaxed", dark ? "text-mist" : "text-slate")}>{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}

const noticeTones = {
  error: { box: "border-red-300 bg-red-50 text-red-900", mark: "bg-red-700", icon: "after:content-['!']" },
  warning: { box: "border-amber-300 bg-amber-50 text-amber-950", mark: "bg-amber-800", icon: "after:content-['!']" },
  success: { box: "border-lime bg-lime-soft text-lime-dark", mark: "bg-lime-dark", icon: "after:content-['✓']" },
  info: { box: "border-line bg-paper-2 text-ink", mark: "bg-slate", icon: "after:content-['i']" },
};

/**
 * Use role="alert" para erros que precisam de atenção imediata e role="status"
 * para confirmar uma ação sem interromper a leitura.
 */
export function Notice({
  tone = "info",
  title,
  children,
  className,
  ...props
}: Omit<ComponentProps<"div">, "title"> & { tone?: keyof typeof noticeTones; title?: ReactNode }) {
  const style = noticeTones[tone];
  return (
    <div className={cn("flex gap-3 rounded-control border p-3 text-sm leading-relaxed", style.box, className)} {...props}>
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white", style.mark, style.icon)} aria-hidden="true" />
      <div className="min-w-0 wrap-anywhere">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-surface border border-dashed border-line-strong bg-paper-2 p-6 text-center sm:p-10", className)}>
      <p className="section-title">{title}</p>
      {children && <div className="mx-auto mt-3 max-w-md text-slate">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

export function Loading({ children, className, skeleton = false }: { children: ReactNode; className?: string; skeleton?: boolean }) {
  return (
    <div role="status" className={cn("text-sm text-slate", className)}>
      <p className="flex items-center gap-3">
        <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-lime-dark motion-reduce:animate-none" aria-hidden="true" />
        {children}
      </p>
      {skeleton && <div className="mt-4 grid gap-2" aria-hidden="true">
        <span className="h-3 max-w-64 rounded-full bg-line" />
        <span className="h-3 max-w-44 rounded-full bg-line" />
      </div>}
    </div>
  );
}

/** Indicador numérico em destaque, usado nos painéis. */
export function Stat({
  label,
  value,
  hint,
  dark = false,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("rounded-surface border p-5", dark ? "border-ink-line bg-ink text-bone" : "border-line bg-white", className)}>
      <p className={cn("text-sm font-bold", dark ? "text-mist" : "text-slate")}>{label}</p>
      <p className={cn("display mt-2 text-4xl tabular-nums", dark && "text-lime")}>{value}</p>
      {hint && <div className={cn("mt-2 text-sm", dark ? "text-mist" : "text-slate")}>{hint}</div>}
    </div>
  );
}
