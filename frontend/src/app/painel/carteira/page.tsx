"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Loading, Notice, PageTitle, cn } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";

const TYPES = [
  { label: "Todos", value: "" },
  { label: "Créditos", value: "DONATION_CREDIT" },
  { label: "Débitos", value: "PURCHASE_DEBIT" },
] as const;
const PAGE_SIZE = 10;
const LOGIN_URL = "/login/?next=%2Fpainel%2Fcarteira%2F";

const pointFormat = new Intl.NumberFormat("pt-BR");
const movementDateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Fortaleza",
});

type Kind = (typeof TYPES)[number]["value"];
type Selection = { kind: Kind; page: number };

type Movement = {
  id: number;
  kind: Exclude<Kind, "">;
  kind_label: string;
  signed_points: number;
  balance_after: number;
  description: string;
  created_at: string;
  donation: number | null;
  order: number | null;
};

type Statement = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Movement[];
};

type Result = { selection: Selection; statement: Statement | null };

function MovementRow({ movement }: { movement: Movement }) {
  const credit = movement.kind === "DONATION_CREDIT";
  return (
    <li className="grid gap-4 border-t border-line px-4 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        <p className="mt-1 font-medium wrap-anywhere">{movement.description || movement.kind_label}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-xs text-slate">
          <span className={cn(
            "border px-2 py-1",
            credit ? "border-lime bg-lime-soft text-lime-dark" : "border-line bg-paper-2 text-slate",
          )}>
            {credit ? "Crédito" : "Débito"}
          </span>
          <time dateTime={movement.created_at}>{movementDateFormat.format(new Date(movement.created_at))}</time>
          {movement.donation !== null && (
            <Link href={`/painel/doacoes/${movement.donation}/`} className="inline-flex min-h-11 items-center underline underline-offset-2">
              Doação #{movement.donation}
            </Link>
          )}
          {movement.order !== null && <span>Pedido #{movement.order}</span>}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:min-w-52 sm:text-right">
        <div>
          <dt className="font-mono text-xs text-slate">Pontos</dt>
          <dd className={cn("mt-1 font-mono text-sm font-medium", credit && "text-lime-dark")}>
            {movement.signed_points > 0 ? "+" : "−"}{pointFormat.format(Math.abs(movement.signed_points))}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-xs text-slate">Saldo após</dt>
          <dd className="mt-1 font-mono text-sm">{pointFormat.format(movement.balance_after)}</dd>
        </div>
      </dl>
    </li>
  );
}

export default function WalletPage() {
  const router = useRouter();
  const [balance, setBalance] = useState<{ balance: number; committed: number; available: number } | null>();
  const [balanceAttempt, setBalanceAttempt] = useState(0);
  const [selection, setSelection] = useState<Selection>({ kind: "", page: 1 });
  const [result, setResult] = useState<Result | null>(null);
  const current = result?.selection === selection ? result : null;
  const statement = current?.statement;
  const totalPages = statement ? Math.max(1, Math.ceil(statement.count / PAGE_SIZE)) : 1;

  useEffect(() => {
    let active = true;

    apiFetch<{ balance: number; committed: number; available: number }>("/api/wallet/").then((wallet) => {
      if (active) setBalance(wallet);
    }).catch((error) => {
      if (!active) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        router.replace(LOGIN_URL);
      } else {
        setBalance(null);
      }
    });

    return () => { active = false; };
  }, [balanceAttempt, router]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(selection.page), page_size: String(PAGE_SIZE) });
    if (selection.kind) query.set("kind", selection.kind);

    apiFetch<Statement>(`/api/wallet/transactions/?${query}`).then((statement) => {
      if (active) setResult({ selection, statement });
    }).catch((error) => {
      if (!active) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        router.replace(LOGIN_URL);
      } else {
        setResult({ selection, statement: null });
      }
    });

    return () => { active = false; };
  }, [router, selection]);

  return (
    <main className="flex-1 bg-paper pb-12">
      <section className="tech-grid border-b border-ink-line bg-ink py-9 text-bone sm:py-12">
        <div className="container-page flex flex-wrap items-end justify-between gap-6">
          <PageTitle title="Carteira de pontos" dark />
          <div className="w-full min-w-0 sm:w-auto" aria-live="polite">
            <p className="font-mono text-xs text-mist">Saldo total de pontos</p>
            <p className="display mt-2 flex flex-wrap items-baseline gap-x-2 text-6xl text-lime sm:text-7xl">
              <span className="min-w-0 wrap-anywhere">{typeof balance?.balance === "number" ? pointFormat.format(balance.balance) : "—"}</span>
              <span className="text-2xl text-bone">pts</span>
            </p>
            {balance && (
              <p className="mt-2 text-sm text-mist">
                {pointFormat.format(balance.available)} disponíveis para compras
                {balance.committed > 0 && (
                  <span> · {pointFormat.format(balance.committed)} comprometidos em reserva</span>
                )}
              </p>
            )}
            {balance === undefined && <p className="sr-only">Carregando saldo…</p>}
            {balance === null && (
              <div className="mt-3">
                <p className="text-sm text-red-300">Não foi possível carregar o saldo.</p>
                <Button
                  className="mt-2"
                  size="sm"
                  variant="outline-dark"
                  onClick={() => {
                    setBalance(undefined);
                    setBalanceAttempt((current) => current + 1);
                  }}
                >
                  Recarregar saldo
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="container-page pt-8">
        <section className="card-white" aria-labelledby="statement-heading" aria-busy={!current}>
          <header className="flex flex-wrap items-start justify-between gap-4 px-4 py-5 sm:px-6">
            <div>
              <h2 id="statement-heading" className="display text-3xl">Extrato de movimentações</h2>
              <p className="mt-2 max-w-md text-sm text-slate">
                A triagem concluída gera créditos. O saldo é pessoal e serve exclusivamente como desconto nas compras do catálogo.
              </p>
            </div>
            <div role="group" aria-label="Tipo de movimentação" className="grid w-full grid-cols-3 border border-line bg-line-strong p-1 sm:w-auto">
              {TYPES.map(({ label, value }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selection.kind === value}
                  onClick={() => setSelection({ kind: value, page: 1 })}
                  className={cn(
                    "min-h-10 px-2 text-sm font-medium sm:px-3",
                    selection.kind === value ? "bg-white text-ink" : "text-slate hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {!current && <Loading className="border-t border-line px-4 py-6 sm:px-6">Carregando extrato…</Loading>}
          {current && !statement && (
            <div className="border-t border-line px-4 py-6 sm:px-6">
              <Notice tone="error" role="alert">Não foi possível carregar o extrato.</Notice>
              <Button className="mt-4" size="sm" variant="outline" onClick={() => setSelection({ ...selection })}>
                Tentar novamente
              </Button>
            </div>
          )}
          {statement && (
            <>
              {statement.results.length > 0 ? (
                <ul>
                  {statement.results.map((movement) => <MovementRow key={movement.id} movement={movement} />)}
                </ul>
              ) : (
                <p className="border-t border-line px-4 py-6 text-slate sm:px-6">
                  {selection.kind ? "Nenhuma movimentação neste filtro." : "Você ainda não tem movimentações no extrato."}
                </p>
              )}
              {(statement.previous || statement.next) && (
                <nav aria-label="Páginas do extrato" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-4 sm:px-6">
                  <span className="font-mono text-xs text-slate">Página {selection.page} de {totalPages}</span>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!statement.previous}
                      onClick={() => setSelection({ ...selection, page: selection.page - 1 })}
                    >
                      Anterior
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!statement.next}
                      onClick={() => setSelection({ ...selection, page: selection.page + 1 })}
                    >
                      Próxima
                    </Button>
                  </div>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
