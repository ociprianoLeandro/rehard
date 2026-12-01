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
  lime: "bg-lime text-ink hover:bg-[#b2d44a]",
  dark: "bg-ink text-bone hover:bg-ink-line",
  outline: "border border-ink text-ink hover:bg-ink hover:text-bone",
  "outline-dark": "border border-mist/60 text-bone hover:border-bone hover:bg-ink-line",
  ghost: "text-ink hover:bg-ink/5",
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
    "inline-flex items-center justify-center gap-2 py-2 text-center font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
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
