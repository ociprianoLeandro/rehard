# Pix no Asaas Sandbox (RH-12)

Integração exclusiva para testes. **Não usar para vendas reais.**

## Configurar
1. Criar conta Asaas Sandbox, chave de API de homologação e cliente **fictício** no Sandbox; obter seu identificador \`cus_...\`. O reHard não armazena CPF do comprador; por isso esta demonstração usa um único cliente Sandbox.
2. Configurar \`ASAAS_SANDBOX_API_KEY\`, \`ASAAS_SANDBOX_CUSTOMER_ID\` e \`ASAAS_WEBHOOK_TOKEN\` **no ambiente da API**, não no frontend/Git.
3. Cadastrar o webhook Asaas para \`https://HOST/api/orders/webhooks/asaas/\`, com evento \`PAYMENT_RECEIVED\` e token de autenticação (aleatório de 32–255 caracteres, diferente da API key). Não configurar redirecionamento.
4. Configurar expiração de pedidos a cada minuto com \`python manage.py expire_orders\`.

## Uso
- Após reservar um item, o comprador acessa \`POST /api/orders/<id>/pix/\` (login + CSRF).
- A API cria a cobrança com \`POST /v3/payments\`, recupera a imagem e código com \`GET /v3/payments/{id}/pixQrCode\`, e guarda uma cobrança por pedido.
- \`GET /api/orders/<id>/\` devolve apenas dados necessários do QR ao comprador.
- \`POST /api/orders/webhooks/asaas/\` valida header \`asaas-access-token\` usando comparação de tempo constante, referência/valor e evento. Em transação, muda \`Order\` para PAID, \`Item\` para SOLD e debita pontos uma vez.
- Webhook repetido não gera venda ou débito duplicado. Evento tardio/cancelado é registrado para **conciliação manual**, sem entregar item nem debitar pontos.

**Limitação crítica:** o vencimento do QR dinâmico no Asaas não coincide necessariamente com a reserva local de 30 minutos. Após expirar a reserva, ainda pode ocorrer Pix pago. A integração registra esse recebimento sem concluir a compra, exigindo estorno/conciliação no Sandbox. Antes de operação real, desenvolver cancelamento de cobrança no provedor e processo de estorno, com monitoramento e controles operacionais.

### Recuperação de cobrança após resposta perdida (RH-15)

O `POST /v3/payments` do Asaas não oferece chave de idempotência. Se a cobrança for criada mas a resposta se perder (timeout, conexão caída, worker reiniciado), a aplicação não sabe o ID e uma nova tentativa duplicaria o Pix. Por isso, antes de criar uma cobrança, `orders/pix.py` consulta `GET /v3/payments?externalReference=rehard-order-<id>`:

| Resultado da consulta | Comportamento |
| --- | --- |
| Nenhuma cobrança, sem tentativa anterior | Persiste intenção e cria com `POST /v3/payments` uma única vez |
| Nenhuma cobrança, com tentativa anterior persistida | Recusa com 409; exige conciliação até localizar a cobrança |
| Uma cobrança com referência **exata**, cliente Sandbox configurado, `billingType=PIX`, valor igual ao total do pedido, `status=PENDING` e não removida | Adota a cobrança existente, sem novo POST |
| Mais de uma correspondência, listagem paginada (`hasMore`) ou cobrança divergente (valor, cliente, tipo ou status diferente de `PENDING`) | Recusa com **409** e registra aviso no log; nada é criado. Exige conferência manual no painel Sandbox |
| Falha ao consultar | Responde 503 sem criar nada |

Se o próprio POST falhar, a consulta é repetida na hora: se a cobrança apareceu, é adotada; se não, a resposta é 503. A intenção fica persistida antes do POST, inclusive após reinício ou rollback. A próxima tentativa apenas consulta e, se a cobrança não estiver visível, responde 409, sem novo POST. Uma recusa de criação não comprovada é tratada conservadoramente como ambígua. A equipe deve conferir o pedido no Sandbox; não limpar a intenção ou criar nova cobrança sem conciliação conclusiva. A documentação do Asaas não garante que o filtro `externalReference` seja exato nem informa se cobranças removidas são listadas, por isso a referência é comparada por igualdade e cobranças com `deleted=true` são ignoradas.

A consulta e a intenção ocorrem sob locks item → pedido em transação independente; apenas a requisição que gravou a intenção pode enviar POST. O POST e a gravação do `Payment` também usam os mesmos locks. Se o processo encerrar antes do POST, o pedido exige conciliação manual: prefere-se indisponibilidade a duplicidade. Cobranças ambíguas anteriores à migration exigem conferência manual. Testes em `backend/orders/test_pix_recovery.py`.

A aplicação continua sem estorno ou cancelamento automático no provedor e não deve ser tratada como financeiramente pronta para produção.

Referências: https://docs.asaas.com/docs/cobrancas-via-pix e https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook .

Na interface de pedidos, um webhook tardio confirmado depois do cancelamento ou expiração mostra um **alerta de conciliação/estorno**, sem afirmar que não ocorreu pagamento. O estado do pedido continua Cancelado/Expirado; a venda não é finalizada automaticamente.


## Validação adicional de eventos

A confirmação de compra só aceita `PAYMENT_RECEIVED` com token de webhook correto e payload de cobrança contendo obrigatoriamente `payment.id`, `value`, `externalReference`, `billingType=PIX`, `status=RECEIVED` e `customer` correspondente ao identificador Sandbox configurado. Os valores são confrontados com o pedido local, e um evento incompleto ou divergente é rejeitado com HTTP 400 (o provedor poderá tentar reenviá-lo).

O objetivo é impedir a conclusão de uma venda com dados insuficientes; não substitui conciliação externa nem tratamento operacional de pagamentos tardios.

## Homologação real do Asaas Sandbox — 12/12/2026

Conta Sandbox autenticada, cliente fictício cadastrado e webhook PAYMENT_RECEIVED provisionado pela API, com token privado e URL HTTPS. Não houve movimentação de dinheiro real.

| Cenário | Evidência |
| --- | --- |
| Pedido #3, item #1 | Cobrança de R$ 340,00 no Sandbox; QR e copia e cola recuperados na mesma cobrança após indisponibilidade inicial |
| Confirmação pelo provedor | Endpoint de simulação Sandbox, status remoto RECEIVED; webhook entregue automaticamente; pagamento local CONFIRMED, pedido PAID e item SOLD |
| Repetição do QR | Mesmo identificador remoto; uma cobrança local |
| Reenvio de evento real | Resposta duplicate; somente uma movimentação de débito de 100 pontos |
| Pedido #4, item #2 | Cobrança Sandbox de R$ 340,00 após expiração simulada; status remoto RECEIVED e pagamento CONFIRMED, mas pedido EXPIRED, item LISTED e nenhum débito |
| Reenvio tardio | Resposta duplicate, sem mudança indevida de estoque ou carteira |
| Persistência | Doação, item, pedidos anteriores e fotos privadas S3 lidos após redeploy e remoção do volume local |

Logs de Railway: `0cfc8161-b4d1-4633-b8e6-1c4118b20287` (pagamento e duplicidade), `7bfccd29-ec87-415a-ac2b-aaa0a3f4c907` (pagamento tardio), `65dc05be-33fb-400d-aa96-b0d2000c29c9` (persistência e primeira cobrança). O QR não estava imediatamente disponível na primeira tentativa; a repetição recuperou a cobrança existente. O modelo Payment armazena identificador do provedor, valor, estados e QR, não dados bancários do comprador.

A expiração foi acelerada somente no pedido de teste alterando seu prazo e executando o serviço de expiração. A conciliação de recebimento tardio continua manual; não foi realizado estorno nem simulado dinheiro em produção. O teste não certifica a operação comercial.

**Endereço atual do receptor:** `https://rehard-lab.up.railway.app/api/orders/webhooks/asaas/`. O responsável informou ter atualizado o webhook existente no painel Sandbox. Validar uma cobrança fictícia controlada e a entrega do evento PAYMENT_RECEIVED no novo domínio (#62) antes de liberar novas compras de demonstração.

**Correção #68:** uma intenção de criação persistida antes do POST impede que uma listagem vazia autorize nova cobrança após uma tentativa ambígua. A migração também sinaliza reservas anteriores sem cobrança local; nesses casos não se cria outro Pix até localizar a cobrança ou concluir conciliação manual. No Django Admin, o filtro de criação Pix em Pedidos permite localizar tentativas sem cobrança local. A confirmação real no domínio atual continua pendente (#62).
