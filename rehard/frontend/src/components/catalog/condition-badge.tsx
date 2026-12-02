import { cn } from "@/components/ui";

const conditionStyles: Record<string, string> = {
  A: "border-lime bg-lime-soft text-lime-dark",
  B: "border-sky-300 bg-sky-50 text-sky-900",
  C: "border-amber-300 bg-amber-50 text-amber-900",
};

export function ConditionBadge({ level }: { level: string }) {
  return (
    <span
      className={cn(
        "shrink-0 border px-2 py-1 font-mono text-xs leading-4",
        conditionStyles[level] ?? "border-line bg-paper-2 text-ink",
      )}
    >
      Nível {level}
    </span>
  );
}
