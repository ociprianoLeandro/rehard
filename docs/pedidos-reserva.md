# Pedidos, reserva e desconto em pontos (RH-11)

Checkout de um item com reserva de 30 minutos e desconto em pontos, sem debitar pontos antes do pagamento (RF20; RN09–RN11, RN18; UC04). A cobrança Pix e a confirmação do pagamento ficam na RH-12.

## 1. Fluxo

```
No catálogo ──reserva (POST /api/orders/)──▶ Reservado ──pagamento confirmado (RH-12)──▶ Vendido
                                                  │
                                                  └─ expirou (30 min) ou foi cancelado ──▶ No catálogo
```

| Pedido | Item | Pontos |
| --- | --- | --- |
| Aguardando pagamento | Reservado | comprometidos: contam para o saldo disponível, mas não são debitados |
| Pago (RH-12) | Vendido | debitados no extrato (`Wallet.debit_order`) |
| Expirado ou Cancelado | volta para No catálogo | liberados; nada é debitado |

## 2. Regras

| Regra | Implementação |
| --- | --- |
| 1 ponto = R$ 0,10; desconto até 30% do preço de venda (RN10) | `PointsPolicy.point_value` e `max_discount_rate`; máximo de pontos = ⌊(preço × 30%) ÷ R$ 0,10⌋ |
| Desconto não deixa saldo negativo (RN11) | os pontos usados não passam do saldo disponível = saldo − pontos comprometidos em pedidos não pagos |
| Reserva de 30 minutos (RN18) | `Order.expires_at = agora + PointsPolicy.reservation_minutes` |
| Débito só após o pagamento (RN18) | a criação do pedido não grava nada no extrato; o débito é feito pela RH-12 |
| Dois compradores não reservam o mesmo item | o item é bloqueado (`SELECT ... FOR UPDATE`) e precisa estar No catálogo; o banco ainda impede duas reservas ativas por item (`orders_order_one_pending_per_item`) |
| Requisição repetida não cria outra reserva | o mesmo comprador pedindo o mesmo item recebe o pedido existente (200) |
| Um pedido pendente por comprador | decisão 3 de `modelo-dados.md`; constraint `orders_order_one_pending_per_buyer` |
| Ordem de bloqueio | sempre o item antes do pedido, na criação, no cancelamento e na expiração, para evitar deadlock |

Toda a lógica está em `orders/services.py`; as views só validam a entrada e traduzem os erros.

## 3. Expiração

Uma reserva vencida é expirada de dois jeitos:

1. **Sob demanda:** toda operação de pedido (resumo, criação, listagem, detalhe e cancelamento) expira antes as reservas vencidas que envolvem o item ou o comprador. Assim um item nunca fica preso por uma reserva vencida quando alguém tenta comprá-lo.
2. **Periodicamente:** o comando abaixo libera as reservas mesmo sem acessos e deve ser agendado a cada minuto em homologação e produção (RH-14).

```bash
docker compose exec api python manage.py expire_orders
```

A expiração muda o pedido para Expirado, devolve o item para No catálogo e registra no histórico do item.

## 4. API

Todas as rotas exigem login, e cada usuário só vê os próprios pedidos (os de outra conta respondem 404). As operações de escrita exigem token CSRF.

| Método e rota | O que faz |
| --- | --- |
| `GET /api/orders/checkout/<item>/` | Resumo antes de reservar: item, saldo, pontos comprometidos e disponíveis, máximo de pontos para o item, valor do ponto, prazo da reserva e eventual pedido pendente. 404 se o item não está no catálogo |
| `POST /api/orders/` `{item, points}` | Reserva e cria o pedido (201), ou devolve o pedido pendente do mesmo item (200) |
| `GET /api/orders/` | Pedidos do usuário, paginados, do mais recente ao mais antigo |
| `GET /api/orders/<id>/` | Detalhe do pedido |
| `POST /api/orders/<id>/cancel/` | Cancela um pedido aguardando pagamento |

Erros de regra respondem 400 com a mensagem (`detail` ou o campo `points`), sem alterar o banco.

## 5. Interface

- `/painel/compra/<item>/`: resumo da compra, escolha dos pontos com o máximo permitido, desconto e total via Pix. O catálogo (RH-10) deve apontar o botão **Comprar** para esta rota.
- `/painel/pedidos/<id>/`: resumo do pedido, contagem regressiva da reserva e cancelamento.
- `/painel/pedidos/`: lista de pedidos, no menu **Meus pedidos**.

## 6. Para a RH-12

Na confirmação do pagamento, numa única transação: bloquear item e pedido nessa ordem; marcar o pedido como Pago com `paid_at`; mudar o item de Reservado para Vendido (`Item.change_status`); se `points_used > 0`, chamar `Wallet.for_user(comprador).debit_order(pedido, points_used)`. O débito não deixa o saldo negativo, e a constraint `one_debit_per_order` impede debitar duas vezes.

Pagamento confirmado depois da expiração da reserva precisa de uma regra própria na RH-12, porque o item pode já ter sido reservado por outra pessoa.
