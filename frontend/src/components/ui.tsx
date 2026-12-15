import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("shrink-0 font-display text-3xl font-bold leading-none tracking-tight", className)}>
      <span className="text-bone">re</span><span className="text-lime">Hard</span>
    </Link>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("eyebrow", className)}>{children}</p>;
}

const titleSizes = {
  md: "text-4xl sm:text-[44px]",
  lg: "text-5xl sm:text-[56px]",
  xl: "text-5xl sm:text-[64px]",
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
      {eyebrow && <Eyebrow className={cn("mb-4", dark && "text-mist")}>{eyebrow}</Eyebrow>}
      <h1 className={cn("display wrap-anywhere", titleSizes[size], dark ? "text-bone" : "text-ink")}>{title}</h1>
      <span className="accent-bar" aria-hidden="true" />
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
  Pendente: "border-amber-300 bg-amber-50 text-amber-900",
  Confirmado: "border-lime bg-lime-soft text-lime-dark",
  Conferir: "border-amber-400 bg-amber-100 text-amber-950",
};

export function StatusPill({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn(
      "inline-flex w-fit items-center gap-2 border px-2 py-1 font-mono text-xs leading-4",
      statusColors[status] ?? "border-line bg-paper-2 text-ink",
      className,
    )}>
      <span className="size-1.5 shrink-0 bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}

const buttonStyles = {
  lime: "bg-lime text-ink shadow-[inset_0_-2px_0_0_rgb(0_0_0/0.12)] hover:bg-[#b2d44a]",
  dark: "bg-ink text-bone hover:bg-ink-line",
  outline: "border border-ink text-ink hover:bg-ink hover:text-bone",
  "outline-dark": "border border-mist/60 text-bone hover:border-bone hover:bg-ink-line",
  ghost: "text-ink hover:bg-ink/5",
  danger: "border border-red-700 text-red-800 hover:bg-red-700 hover:text-white",
};

const buttonSizes = {
  sm: "min-h-9 px-3 text-sm",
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
    "inline-flex items-center justify-center gap-2 py-2 text-center font-medium transition-[color,background-color,border-color,transform] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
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

/** Cabeçalho escuro padrão das páginas, com a grade técnica do reHard. */
export function PageHero({
  eyebrow,
  title,
  description,
  back,
  actions,
  children,
  size = "lg",
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
  size?: keyof typeof titleSizes;
}) {
  return (
    <section className="tech-grid border-b border-ink-line bg-ink text-bone">
      <div className="container-page py-8 sm:py-12">
        {back && (
          <Link href={back.href} className="mb-5 inline-flex items-center gap-2 font-mono text-xs text-mist transition-colors hover:text-lime">
            <span aria-hidden="true">←</span> {back.label}
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0 max-w-3xl">
            <PageTitle dark eyebrow={eyebrow} title={title} size={size} />
            {description && <div className="mt-5 max-w-2xl leading-relaxed text-bone/85">{description}</div>}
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
  warning: { box: "border-amber-300 bg-amber-50 text-amber-950", mark: "bg-amber-500", icon: "after:content-['!']" },
  success: { box: "border-lime bg-lime-soft text-lime-dark", mark: "bg-lime-dark", icon: "after:content-['✓']" },
  info: { box: "border-line bg-paper-2 text-ink", mark: "bg-slate", icon: "after:content-['i']" },
};

/**
 * Mensagem em caixa com marca lateral. O papel ARIA fica a cargo de quem usa,
 * para não mudar o que leitores de tela (e os testes) já esperam de cada tela.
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
    <div className={cn("relative flex gap-3 border p-3 pl-4 text-sm leading-relaxed", style.box, className)} {...props}>
      <span className={cn("absolute inset-y-0 left-0 w-1", style.mark)} aria-hidden="true" />
      {/* O ícone vem do CSS para não entrar no texto lido pelos leitores de tela. */}
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center font-mono text-[11px] font-bold text-white", style.mark, style.icon)} aria-hidden="true" />
      <div className="min-w-0 wrap-anywhere">
        {title && <p className="font-medium">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** Estado vazio com moldura tracejada, no tom de bancada do laboratório. */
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
    <div className={cn("border border-dashed border-[#9ba198] bg-paper-2 p-6 text-center sm:p-10", className)}>
      <span className="mx-auto mb-4 grid size-10 place-items-center border border-line bg-white font-mono text-sm text-slate after:content-['∅']" aria-hidden="true" />
      <p className="section-title text-2xl sm:text-3xl">{title}</p>
      {children && <div className="mx-auto mt-3 max-w-md text-slate">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}

/** Texto de carregamento com indicador discreto. */
export function Loading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="status" className={cn("flex items-center gap-3 text-sm text-slate", className)}>
      <span className="relative flex size-2.5" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping bg-lime opacity-75" />
        <span className="relative inline-flex size-2.5 bg-lime-dark" />
      </span>
      {children}
    </p>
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
    <div className={cn("border p-5", dark ? "border-ink-line bg-ink text-bone" : "border-line bg-white", className)}>
      <p className={cn("font-mono text-xs uppercase tracking-wider", dark ? "text-mist" : "text-slate")}>{label}</p>
      <p className={cn("display mt-2 text-5xl", dark && "text-lime")}>{value}</p>
      {hint && <div className={cn("mt-2 text-sm", dark ? "text-mist" : "text-slate")}>{hint}</div>}
    </div>
  );
}
