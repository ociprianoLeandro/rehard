"use client";

import { Button, ButtonLink, PageTitle } from "@/components/ui";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main id="conteudo" tabIndex={-1} className="container-page flex flex-1 flex-col justify-center py-12 sm:py-20">
      <PageTitle eyebrow="Falha temporária" title="Não foi possível carregar esta página." />
      <p role="alert" className="mt-5 max-w-xl text-slate">
        Tente novamente. Se uma operação de compra ou doação estava em andamento,
        consulte o histórico antes de repetir o envio.
      </p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <Button onClick={() => retry()}>Tentar novamente</Button>
        <ButtonLink href="/painel/" variant="outline">Acessar painel</ButtonLink>
        <ButtonLink href="/" variant="ghost">Voltar ao início</ButtonLink>
      </div>
    </main>
  );
}
