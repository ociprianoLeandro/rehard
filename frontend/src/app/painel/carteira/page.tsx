"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

type Wallet = {
  balance: number;
  updated_at: string | null;
};

type Movement = {
  id: number;
  kind: "DONATION_CREDIT" | "PURCHASE_DEBIT";
  kind_label: string;
  points: number;
  signed_points: number;
  balance_after: number;
  description: string;
  donation: number | null;
  order: number | null;
  created_at: string;
};

type Statement = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Movement[];
};

type Loaded = {
  page: number;
  wallet?: Wallet;
  statement?: Statement;
  error?: string;
};

const PAGE_SIZE = 10;

const numberFormat = new Intl.NumberFormat("pt-BR");

function formatDate(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function formatSigned(points: number) {
  return `${points > 0 ? "+" : "−"}${numberFormat.format(Math.abs(points))}`;
}

export default function CarteiraPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      apiFetch<Wallet>("/api/wallet/"),
      apiFetch<Statement>(`/api/wallet/transactions/?page=${page}&page_size=${PAGE_SIZE}`),
    ])
      .then(([wallet, statement]) => {
        if (!cancelled) setLoaded({ page, wallet, statement });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          router.replace("/login/");
        } else {
          setLoaded({ page, error: "Não foi possível carregar sua carteira. Tente novamente." });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [page, router]);

  const loading = loaded === null || loaded.page !== page;
  const wallet = loaded?.wallet;
  const statement = loaded?.statement;
  const totalPages = statement ? Math.max(1, Math.ceil(statement.count / PAGE_SIZE)) : 1;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-12">
      <Link href="/painel/" className="text-sm underline">
        ← Voltar ao painel
      </Link>

      <h1 className="mt-4 text-2xl font-semibold">Minha carteira de pontos</h1>

      {loaded?.error && !loading ? (
        <p role="alert" className="mt-6 text-red-600">
          {loaded.error}
        </p>
      ) : null}

      <section
        aria-labelledby="saldo-titulo"
        className="mt-6 rounded-md border border-foreground/20 p-4"
      >
        <h2 id="saldo-titulo" className="text-sm text-foreground/70">
          Saldo disponível
        </h2>
        <p className="mt-1 text-3xl font-semibold" aria-live="polite">
          {wallet ? `${numberFormat.format(wallet.balance)} pontos` : "—"}
        </p>
        <p className="mt-2 text-xs text-foreground/70">
          Os pontos são creditados quando a triagem da sua doação é concluída e servem apenas como
          desconto em compras no catálogo. Não podem ser transferidos nem trocados por dinheiro.
        </p>
      </section>

      <section aria-labelledby="extrato-titulo" className="mt-8">
        <h2 id="extrato-titulo" className="text-lg font-semibold">
          Extrato
        </h2>

        {loading && !loaded?.error ? <p className="mt-4">Carregando...</p> : null}

        {!loading && statement && statement.results.length === 0 ? (
          <p className="mt-4 text-foreground/70">
            Você ainda não tem movimentações. Doe um equipamento para ganhar seus primeiros pontos.
          </p>
        ) : null}

        {!loading && statement && statement.results.length > 0 ? (
          <>
            <ul className="mt-4 divide-y divide-foreground/10 rounded-md border border-foreground/20">
              {statement.results.map((movement) => (
                <li key={movement.id} className="flex items-start justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <p className="font-medium">{movement.kind_label}</p>
                    {movement.description ? (
                      <p className="mt-0.5 text-sm text-foreground/70">{movement.description}</p>
                    ) : null}
                    <p className="mt-1 text-xs text-foreground/60">
                      {formatDate(movement.created_at)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`font-semibold ${
                        movement.signed_points > 0 ? "text-green-700" : "text-red-700"
                      }`}
                    >
                      {formatSigned(movement.signed_points)} pts
                    </p>
                    <p className="mt-1 text-xs text-foreground/60">
                      Saldo: {numberFormat.format(movement.balance_after)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <nav aria-label="Paginação do extrato" className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
                disabled={!statement.previous}
                className="rounded-md border border-foreground/20 px-3 py-2 text-sm disabled:opacity-50"
              >
                Anterior
              </button>
              <span className="text-sm text-foreground/70">
                Página {page} de {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={!statement.next}
                className="rounded-md border border-foreground/20 px-3 py-2 text-sm disabled:opacity-50"
              >
                Próxima
              </button>
            </nav>
          </>
        ) : null}
      </section>
    </main>
  );
}
