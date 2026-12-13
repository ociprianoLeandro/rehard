"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink, Loading, Notice, PageTitle, Pagination, cn } from "@/components/ui";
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
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate">
          <span className={cn(
            "rounded-full border px-2 py-1 font-medium",
            credit ? "border-lime bg-lime-soft text-lime-dark" : "border-line bg-paper-2 text-slate",
          )}>
            {credit ? "Crédito" : "Débito"}
          </span>
          <time dateTime={movement.created_at}>{movementDateFormat.format(new Date(movement.created_at))}</time>
          {movement.donation !== null && (
            <Link href={`/painel/doacoes/${movement.donation}/`} className="underline underline-offset-2">
              Doação #{movement.donation}
            </Link>
          )}
          {movement.order !== null && (
            <Link href={`/painel/pedidos/${movement.order}/`} className="underline underline-offset-2">
              Pedido #{movement.order}
            </Link>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:min-w-52 sm:text-right">
        <div>
          <dt className="text-xs text-slate">Pontos</dt>
          <dd className={cn("mt-1 text-base font-semibold tabular-nums", credit && "text-lime-dark")}>
            {movement.signed_points > 0 ? "+" : "−"}{pointFormat.format(Math.abs(movement.signed_points))}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate">Saldo após</dt>
          <dd className="mt-1 text-base tabular-nums">{pointFormat.format(movement.balance_after)}</dd>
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
    <main id="conteudo" tabIndex={-1} className="container-page flex-1 py-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <PageTitle title="Carteira de pontos" size="md" />
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate">
            A triagem concluída gera créditos. Os pontos são pessoais e servem como desconto no catálogo.
          </p>
        </div>
        <ButtonLink href="/catalogo/" variant="outline">Explorar catálogo <span aria-hidden="true">↗</span></ButtonLink>
      </header>

      <section className="card-white mt-6 overflow-hidden" aria-label="Resumo da carteira" aria-live="polite">
        {balance ? (
          <div className="grid grid-cols-2 sm:grid-cols-3">
            <div className="col-span-2 min-w-0 bg-ink p-4 text-bone sm:col-span-1 sm:p-5">
              <p className="wrap-anywhere text-sm text-mist">
                <span className="mb-1 block text-4xl font-semibold tabular-nums tracking-tight text-white">{pointFormat.format(balance.available)}</span>{" "}
                disponíveis para compras
              </p>
            </div>
            <div className="min-w-0 p-4 sm:p-5">
              <p className="wrap-anywhere text-3xl font-semibold tabular-nums tracking-tight">
                {pointFormat.format(balance.balance)}
              </p>
              <p className="mt-1 text-sm text-slate">Saldo total de pontos</p>
            </div>
            <div className="min-w-0 border-l border-line p-4 sm:p-5">
              <p className="wrap-anywhere text-sm text-slate">
                <span className="mb-1 block text-3xl font-semibold tabular-nums tracking-tight text-ink">{pointFormat.format(balance.committed)}</span>{" "}
                comprometidos em reserva
              </p>
            </div>
          </div>
        ) : balance === undefined ? (
          <Loading className="p-5">Carregando saldo…</Loading>
        ) : (
          <div className="p-4 sm:p-5">
            <Notice tone="error" role="alert">Não foi possível carregar o saldo.</Notice>
            <Button
              className="mt-3"
              size="sm"
              variant="outline"
              onClick={() => {
                setBalance(undefined);
                setBalanceAttempt((current) => current + 1);
              }}
            >
              Recarregar saldo
            </Button>
          </div>
        )}
      </section>

      <div className="pt-6">
        <section className="card-white" aria-labelledby="statement-heading" aria-busy={!current}>
          <header className="flex flex-wrap items-start justify-between gap-4 px-4 py-5 sm:px-6">
            <div>
              <h2 id="statement-heading" className="text-xl font-semibold tracking-tight">Extrato de movimentações</h2>
            </div>
            <div role="group" aria-label="Tipo de movimentação" className="grid w-full grid-cols-3 gap-1 rounded-lg border border-line bg-paper p-1 sm:w-auto">
              {TYPES.map(({ label, value }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selection.kind === value}
                  onClick={() => setSelection({ kind: value, page: 1 })}
                  className={cn(
                    "min-h-10 rounded-md px-2 text-sm font-medium transition-colors sm:px-3",
                    selection.kind === value ? "bg-white text-ink ring-1 ring-line" : "text-slate hover:bg-white hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>

          {!current && <Loading skeleton className="border-t border-line px-4 py-6 sm:px-6">Carregando extrato…</Loading>}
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
                <Pagination
                  label="Páginas do extrato"
                  className="border-t border-line px-4 py-4 sm:px-6"
                  previous={statement.previous ? () => setSelection({ ...selection, page: selection.page - 1 }) : null}
                  next={statement.next ? () => setSelection({ ...selection, page: selection.page + 1 }) : null}
                >
                  Página {selection.page} de {totalPages}
                </Pagination>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
