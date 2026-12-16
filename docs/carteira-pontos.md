# Carteira e pontos do reHard

Crédito de pontos na conclusão da triagem e consulta de saldo e extrato (RF14, RF15, RF16; RN06–RN11, RN16; RNF08). O modelo de dados da carteira está em [`modelo-dados.md`](modelo-dados.md); este documento descreve o comportamento e a API.

## 1. Cálculo dos pontos

| Etapa | Regra | Onde |
| --- | --- | --- |
| Preço sugerido do item | referência da categoria × percentual do nível (A 70%, B 50%, C 25%, D 0%), gravado no item na triagem (RN06) | `PointsPolicy.suggested_price` |
| Pontos da doação | 50 pontos base + 1 ponto por R$ 1,00 da soma dos preços sugeridos dos itens aproveitados (RN07) | `PointsPolicy.donation_points` |
| Itens aproveitados | níveis A, B e C. O nível D vai à reciclagem e não soma | `wallet.services.usable_items` |
| Arredondamento | a **soma** dos preços é arredondada para o real mais próximo, meio real para cima: R$ 199,49 → 199; R$ 199,50 e R$ 199,90 → 200 | `PointsPolicy.donation_points` |

Os parâmetros (50 pontos base, percentuais) vêm da `PointsPolicy` vigente no momento da conclusão. O arredondamento segue a decisão registrada em `modelo-dados.md` (seção 9) e **ainda precisa ser validado com a equipe/laboratório** para preços com centavos.

## 2. Conclusão da triagem

`wallet.services.complete_triage(donation, by=tecnico)` é o ponto único de conclusão. A API do laboratório (RH-06) deve chamá-lo ao confirmar o UC02, dentro do seu próprio fluxo.

| Situação | Resultado |
| --- | --- |
| Doação em triagem, com laudo e ao menos um item A, B ou C | status **Concluída**; credita 50 + pontos dos itens |
| Doação em triagem, com laudo e nenhum item aproveitado (só nível D ou sem itens) | status **Reciclada**; credita apenas os 50 pontos base (RN07) |
| Doação já Concluída ou Reciclada (segunda chamada) | nada muda; devolve o crédito existente com `created=False` |
| Doação fora de "Em triagem" (Cadastrada, Recebida, Cancelada) | `ValidationError` (`triage_not_in_progress`); sem crédito (RN08) |
| Doação em triagem sem laudo técnico | `ValidationError` (`report_required`); sem crédito |

Conclusão e crédito acontecem na mesma transação: se o crédito falhar, o status volta a "Em triagem".

### Idempotência (três camadas)

1. A linha da doação é bloqueada (`SELECT ... FOR UPDATE`); uma chamada simultânea espera e, ao entrar, vê a doação já finalizada.
2. A transição de status só é válida a partir de "Em triagem".
3. O banco barra o segundo crédito: constraint `wallet_pointtransaction_one_credit_per_donation`.

### Garantias da carteira

- Saldo nunca negativo: `CHECK` no banco (RN11).
- Extrato imutável: o model recusa alterar/remover e um trigger bloqueia `UPDATE` e `DELETE`, inclusive por SQL direto (RN16, RNF08).
- Não existe operação de transferência nem de conversão em dinheiro, no código ou na API (RN09).

## 3. API

Todas as rotas exigem login (sessão) e respondem apenas ao dono: o usuário logado só vê a própria carteira, qualquer que seja a função (técnico e administrador inclusive). Não há parâmetro para consultar outro usuário. O extrato de todos os usuários fica numa rota separada, só do administrador: `GET /api/admin/points/` (ver [`area-admin.md`](area-admin.md)). Somente `GET`; os demais métodos respondem 405.

| Rota | Resposta |
| --- | --- |
| `GET /api/wallet/` | `{"balance": 440, "updated_at": "..."}`. Quem ainda não tem carteira recebe `balance: 0` e `updated_at: null` (a carteira não é criada em um GET) |
| `GET /api/wallet/transactions/` | extrato paginado, do mais recente ao mais antigo |

O extrato aceita `page`, `page_size` (padrão 20, máximo 100) e o filtro opcional `kind` (`DONATION_CREDIT` ou `PURCHASE_DEBIT`). Exemplo de resposta:

```json
{
  "count": 2,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 7,
      "kind": "PURCHASE_DEBIT",
      "kind_label": "Débito em compra",
      "points": 120,
      "signed_points": -120,
      "balance_after": 320,
      "description": "Compra",
      "donation": null,
      "order": 3,
      "created_at": "2026-11-30T20:15:00-03:00"
    }
  ]
}
```

`points` é sempre positivo. `signed_points` traz o sinal (crédito +, débito −). `balance_after` indica o saldo logo depois daquela movimentação. `balance` indica o saldo atual e é consultado separadamente do extrato.

## 4. Painel

A tela `/painel/carteira/` mostra o saldo e o extrato com 10 movimentações por página, filtro por tipo, estado vazio e mensagem de erro. O layout funciona sem rolagem horizontal a partir de 360 px (RNF04).

## 5. Decisões a confirmar

| # | Decisão | Motivo |
| --- | --- | --- |
| 1 | Triagem só conclui com doação "Em triagem" **e** laudo registrado | UC02 (passo 3) e RF10; sem laudo a triagem é considerada inconclusa |
| 2 | Itens ainda "Identificado" na conclusão não bloqueiam o crédito | resolvido na RH-06: a API de triagem move todos os itens para o destino do nível antes de chamar `complete_triage()`, na mesma transação (ver [`laboratorio-triagem.md`](laboratorio-triagem.md)) |
| 3 | O serviço fica em `wallet/services.py` | respeita a direção de dependência `... ← laboratory ← orders ← wallet` (seção 1 de `modelo-dados.md`) |
| 4 | Política com 0 ponto base e sem itens: conclui sem criar movimentação | o extrato não aceita movimentação de 0 ponto |
| 5 | Arredondamento da soma para o real mais próximo | ver seção 1; validar com a equipe |
