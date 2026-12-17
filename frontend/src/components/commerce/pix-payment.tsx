import { Button, Loading, Notice } from "@/components/ui";
import { remainingLabel, type Order } from "@/lib/orders";

export type OrderAction = "pix" | "cancel" | "refresh";
export type PixReview = "previous-attempt" | "manual" | null;

export function PixPayment({ order, now, action, copied, review, onGenerate, onCopy, onCancel, onRefresh }: {
  order: Order;
  now: number;
  action: OrderAction | null;
  copied: boolean;
  review: PixReview;
  onGenerate: () => void;
  onCopy: () => void;
  onCancel: () => void;
  onRefresh: () => void;
}) {
  const payment = order.payment;
  const hasCode = Boolean(payment?.pix_copy_paste);
  const hasQr = Boolean(payment?.pix_qr_code);
  const incomplete = !hasCode || !hasQr;
  const pixLoading = action === "pix";

  return (
    <section className="overflow-hidden rounded-surface border border-line bg-white" aria-labelledby="pix-title">
      <div className="focus-on-dark flex flex-wrap items-center justify-between gap-3 bg-ink p-4 text-bone sm:px-6 sm:py-5">
        <div>
          <p className="text-xs font-semibold text-mist">Asaas Sandbox</p>
          <h2 id="pix-title" className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Pagamento via Pix</h2>
        </div>
        <div className="rounded-control border border-mist/40 px-3 py-2">
          <p className="text-xs font-medium text-mist">Reserva expira em</p>
          <p role="timer" aria-label="Tempo restante da reserva" className="mt-0.5 font-mono text-lg leading-tight font-medium tabular-nums">
            {remainingLabel(order.expires_at, now)}
          </p>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        <p className="text-sm text-slate">Use o Pix apenas no ambiente de testes do Asaas.</p>
        {review === "manual" && (
          <div className="mt-4 space-y-3">
            <Notice tone="warning" title="Cobrança Pix em conciliação" role="alert">
              A equipe precisa verificar a tentativa anterior no Asaas. Se já iniciou um pagamento, aguarde a atualização do pedido antes de qualquer nova ação.
            </Notice>
            <Button variant="outline" disabled={Boolean(action)} onClick={onRefresh}>
              {action === "refresh" ? "Atualizando…" : "Atualizar pedido"}
            </Button>
          </div>
        )}
        {(hasQr || hasCode) && (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-paper-2 p-3 sm:p-4">
            {hasQr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`data:image/png;base64,${payment?.pix_qr_code}`}
                alt="QR Code Pix de teste"
                className="mx-auto size-36 rounded-lg border border-line bg-white p-1 sm:size-40"
              />
            )}
            {hasCode && (
              <div className="min-w-0 flex-[1_1_12rem]">
                <label htmlFor="pix-code" className="label">Pix copia e cola (Sandbox)</label>
                <textarea
                  id="pix-code"
                  readOnly
                  value={payment?.pix_copy_paste}
                  className="input block resize-y font-mono text-xs leading-relaxed"
                  rows={3}
                  onFocus={(event) => event.target.select()}
                />
                <Button variant="outline" className="mt-3 w-full" disabled={Boolean(action)} onClick={onCopy}>
                  {copied ? "Código copiado" : "Copiar código Pix"}
                </Button>
                {copied && <p role="status" className="mt-2 text-xs text-lime-dark">Código copiado para a área de transferência.</p>}
              </div>
            )}
          </div>
        )}

        {incomplete && review !== "manual" && (
          <div className="mt-4 space-y-3">
            {pixLoading && <Loading>Preparando QR Code. A consulta se repete automaticamente para esta cobrança.</Loading>}
            {review === "previous-attempt" && !pixLoading && (
              <Notice tone="warning" title="Tentativa Pix em verificação" role="status">
                Uma tentativa anterior está registrada. A consulta verifica essa mesma cobrança e recupera o QR Code assim que ele estiver disponível.
              </Notice>
            )}
            {!pixLoading && payment && (
              <Notice tone="info" role="status">Cobrança criada. O QR Code completo ainda está sendo preparado.</Notice>
            )}
            <Button size="lg" className="w-full" disabled={Boolean(action)} onClick={onGenerate}>
              {pixLoading ? "Consultando…" : payment ? "Consultar QR Code" : review ? "Consultar tentativa Pix" : "Gerar Pix Sandbox"}
            </Button>
          </div>
        )}

        <p className="mt-4 text-sm leading-relaxed text-slate">
          {payment && "Esta página atualiza o status automaticamente. "}
          Os pontos são debitados após a confirmação do pagamento.
        </p>
        <div className="mt-5 flex justify-end border-t border-line pt-3">
          <Button variant="danger" disabled={Boolean(action)} onClick={onCancel}>
            {action === "cancel" ? "Cancelando…" : "Cancelar pedido"}
          </Button>
        </div>
      </div>
    </section>
  );
}
