import { formatDay, formatNumber } from "@/lib/admin";

type Week = { week_start: string; donations_received: number; items_sold: number };

// Par validado para daltonismo (ΔE ≥ 30). O verde claro tem contraste baixo
// sobre o branco, por isso o gráfico tem legenda, valores na dica e tabela.
const series = [
  { key: "donations_received", label: "Doações recebidas", color: "#4e6613" },
  { key: "items_sold", label: "Itens vendidos", color: "#8aab2a" },
] as const;

/** Barras agrupadas por semana, sem biblioteca: duas séries num único eixo. */
export function WeeklyChart({ weeks }: { weeks: Week[] }) {
  const max = Math.max(1, ...weeks.flatMap((week) => [week.donations_received, week.items_sold]));

  return (
    <figure className="mt-4">
      <ul className="flex flex-wrap gap-4 text-sm" aria-label="Legenda">
        {series.map((entry) => (
          <li key={entry.key} className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: entry.color }} aria-hidden="true" />
            {entry.label}
          </li>
        ))}
      </ul>

      <div className="relative mt-4 h-48 border-b border-line" aria-hidden="true">
        <span className="absolute -top-2 left-0 font-mono text-[11px] text-slate">{formatNumber(max)}</span>
        <span className="absolute inset-x-0 top-0 ml-8 border-t border-dashed border-line" />
        <div className="absolute inset-0 ml-8 flex items-end gap-2 sm:gap-3">
          {weeks.map((week) => (
            <div key={week.week_start} className="group relative flex h-full flex-1 items-end justify-center gap-0.5">
              {series.map((entry) => {
                const value = week[entry.key];
                return (
                  <span
                    key={entry.key}
                    className="block w-full max-w-6 rounded-t-[4px]"
                    style={{ height: `${(value / max) * 100}%`, minHeight: value ? 2 : 0, background: entry.color }}
                  />
                );
              })}
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max -translate-x-1/2 border border-ink bg-ink px-2 py-1 text-xs text-bone group-hover:block">
                Semana de {formatDay(week.week_start)}
                <br />
                {series.map((entry) => `${entry.label}: ${formatNumber(week[entry.key])}`).join(" · ")}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-8 mt-1 flex gap-2 sm:gap-3" aria-hidden="true">
        {weeks.map((week) => (
          <span key={week.week_start} className="flex-1 text-center font-mono text-[10px] text-slate">{formatDay(week.week_start)}</span>
        ))}
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-slate">Ver os números em tabela</summary>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">Doações recebidas e itens vendidos por semana</caption>
          <thead>
            <tr className="font-mono text-xs uppercase text-slate">
              <th className="py-1">Semana de</th>
              {series.map((entry) => <th key={entry.key} className="py-1 text-right">{entry.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.week_start} className="border-t border-line">
                <td className="py-1">{formatDay(week.week_start)}</td>
                {series.map((entry) => <td key={entry.key} className="py-1 text-right">{formatNumber(week[entry.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
