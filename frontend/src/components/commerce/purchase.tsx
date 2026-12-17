import Link from "next/link";
import { ConditionBadge } from "@/components/catalog/condition-badge";
import { cn } from "@/components/ui";
import { conditionDescription } from "@/lib/catalog";
import { formatMoney, type CheckoutItem } from "@/lib/orders";

const steps = ["Revisão", "Pagamento", "Confirmação"];

export function PurchaseSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Etapas da compra" className="flex flex-wrap gap-x-3 gap-y-2 text-xs sm:gap-x-5 sm:text-sm">
      {steps.map((label, index) => {
        const step = index + 1;
        return (
          <li key={label} aria-current={current === step ? "step" : undefined} className={cn(
            "flex items-center gap-1.5",
            current === step ? "font-semibold text-ink" : "text-slate",
          )}>
            <span aria-hidden="true" className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
              step <= current ? "border-lime bg-lime-soft text-lime-dark" : "border-line bg-white text-slate",
            )}>
              {step < current ? "✓" : step}
            </span>
            {label}
            {step < current && <span className="sr-only">, concluída</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function CommerceBack({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate hover:text-ink">
      <span aria-hidden="true">←</span> {label}
    </Link>
  );
}

export function itemTitle(item: CheckoutItem) {
  return item.description.split(/\r?\n/, 1)[0].trim() || item.category_name;
}

export function PurchaseItem({ item }: { item: CheckoutItem }) {
  const description = item.description.split(/\r?\n/).slice(1).join("\n").trim();

  return (
    <div>
      <p className="text-sm font-medium text-slate">{item.category_name}</p>
      <h2 className="mt-1 wrap-anywhere text-xl leading-snug font-semibold tracking-tight sm:text-2xl">{itemTitle(item)}</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate">
        <ConditionBadge level={item.condition_level} />
        <span>{conditionDescription(item.condition_level_label)}</span>
      </div>
      {description && <p className="mt-3 whitespace-pre-line wrap-anywhere text-sm leading-relaxed text-slate">{description}</p>}
    </div>
  );
}

export function OrderAmounts({ price, discount, total, points, announceTotal = false }: {
  price: string | number;
  discount: string | number;
  total: string | number;
  points?: number;
  announceTotal?: boolean;
}) {
  return (
    <dl className="space-y-2.5 text-sm tabular-nums">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-slate">Preço do item</dt>
        <dd className="shrink-0 font-medium">{formatMoney(price)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-slate">Desconto{points !== undefined && ` (${points.toLocaleString("pt-BR")} pontos)`}</dt>
        <dd className="shrink-0 font-medium">− {formatMoney(discount)}</dd>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-line pt-3.5 font-semibold">
        <dt>Total via Pix</dt>
        <dd className="text-2xl leading-tight tracking-tight" aria-live={announceTotal ? "polite" : undefined}>{formatMoney(total)}</dd>
      </div>
    </dl>
  );
}
