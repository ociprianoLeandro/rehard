"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="container-page flex flex-1 flex-col justify-center py-16 sm:py-24">
      <p className="font-mono text-xs uppercase tracking-wider text-slate">Falha temporária</p>
      <h1 className="display mt-4 text-5xl">Não foi possível carregar esta página.</h1>
      <p role="alert" className="mt-5 max-w-xl text-slate">
        Tente novamente. Se uma operação de compra ou doação estava em andamento,
        consulte o histórico antes de repetir o envio.
      </p>
      <div className="mt-8 flex flex-wrap gap-4">
        <button type="button" onClick={reset} className="bg-lime px-5 py-3 font-medium text-ink">Tentar novamente</button>
        <Link href="/painel/" className="border border-ink px-5 py-3 font-medium">Acessar painel</Link>
        <Link href="/" className="px-5 py-3 font-medium underline">Voltar ao início</Link>
      </div>
    </main>
  );
}
