# Limitações conhecidas (RH-13)

Levantamento feito sobre o código da branch `chore/RH-13-auditoria-dependencias`, lendo os apps do backend, o frontend, o `compose.yaml`, o `Dockerfile`, o `settings.py` e os documentos de `docs/`. Cada item aponta onde a evidência está. A aplicação **não foi executada** neste levantamento (ver [`cenarios-negativos.md`](cenarios-negativos.md)).

Legenda: **Bloqueante** impede cumprir um critério de aceite da RH-13; **Pendente** precisa de decisão ou trabalho antes do deploy; **Aceita** é uma restrição consciente do MVP.

## Bloqueante

### 1. Pagamento Pix e webhook não existem (RH-12)

| | |
|---|---|
| Evidência | `orders/urls.py` só tem listagem, checkout, detalhe e cancelamento. Nenhum código marca `Order` como `PAID`, muda o item para `SOLD` nem chama `Wallet.debit_order()`. Só existem os modelos `Payment` e as constraints do banco. Nenhuma das branches do repositório é da RH-12. |
| Efeito | O teste ponta a ponta termina em "reservar": a etapa "pagar Pix em Sandbox" é impossível. A interface já diz "Pague com Pix" (`product-detail.tsx`, `painel/compra/[itemId]`), mas não há tela de pagamento. A reserva apenas expira em 30 minutos. Os pontos nunca são debitados e nenhum item chega a vendido. |
| Critérios afetados | "Fluxo central aprovado com evidências de execução"; "sem débito duplicado ou venda duplicada" só está garantido pelas travas do banco, não pelo fluxo real. O cenário "webhook duplicado" não pode ser validado. |
| O que já protege | `orders_payment_unique_external_id`, `orders_payment_one_confirmed_per_order`, `orders_order_one_paid_per_item`, datas obrigatórias na confirmação e `one_debit_per_order` na carteira (testes em `orders/tests.py`, `wallet/test_transactions.py` e `core/test_negative_scenarios.py`). |
| Regra ainda sem dono | Pagamento confirmado **depois** da expiração da reserva: o item pode já ter sido reservado por outra pessoa (`docs/pedidos-reserva.md`, seção 6). |

## Pendente antes do deploy

### 2. Pasta `rehard/` aninhada e rastreada pelo git

23 arquivos em `rehard/backend`, `rehard/frontend` e `rehard/docs` estão no git. É uma cópia **divergente** do catálogo da RH-10: 10 arquivos diferem dos originais e 3 só existem nela (`rehard/backend/laboratory/catalog_rules.py`, `rehard/backend/orders/test_catalog_visibility.py`, `rehard/frontend/src/components/catalog/catalog-states.tsx`). O Django e o Next não importam dessa pasta, então ela é código morto, e os testes dela **nunca rodam** (o descobridor parte de `backend/`). Risco: alguém corrigir o arquivo errado. Decidir qual versão vale e remover a outra; não removi nada.

### 3. Execução em produção não está configurada

- `compose.yaml` e `backend/Dockerfile` sobem com `runserver`, e o frontend com `next dev`. O `gunicorn` está no `requirements.txt`, mas não é usado.
- `settings.py` não define `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_SSL_REDIRECT` nem HSTS, não define `STATIC_ROOT` e não configura `LOGGING`.
- Pontos positivos para o critério "não expõe secrets": `DJANGO_SECRET_KEY` é obrigatória (sem valor padrão no código), `DJANGO_DEBUG` assume desligado e o `.env` não é rastreado (`.gitignore`). O ZIP enviado traz um `.env` local; não compartilhe o ZIP fora da equipe.

### 4. Fotos privadas ficam em disco local, sem persistência definida

O padrão é `backend/private_media` (`DONATION_PHOTO_ROOT`). No `compose.yaml` isso só persiste por causa do bind mount de `./backend`; não há volume dedicado, backup nem replicação. No deploy é preciso apontar `DONATION_PHOTO_ROOT` para um volume persistente e incluí-lo no backup. A privacidade em si está testada (`core/test_authorization.py`, `PrivateFilesTests`).

### 5. A liberação de reservas vencidas depende de agendamento

`expire_stale_orders()` roda quando o próprio comprador abre, lista ou cancela pedidos, ao criar um pedido, e pelo comando `expire_orders`. As views públicas do catálogo não chamam essa rotina. Sem um agendador, um item com reserva vencida continua "Reservado", fora da lista de disponíveis, até alguém acionar uma dessas operações. O comando precisa rodar a cada minuto (cron ou agendador da plataforma); nada disso está no `compose.yaml`.

### 6. Sem limite de tentativas em login e cadastro

Não há throttling do DRF nem outro controle contra tentativa repetida de senha ou criação em massa de contas (`rest_framework` está configurado só com autenticação por sessão e `IsAuthenticated`).

### 7. Medições da homologação ainda não foram executadas

Ferramentas, protocolo e tabelas de resultado estão prontos em [`homologacao.md`](homologacao.md), mas **nenhuma medição foi feita**:

- **Desempenho do catálogo (p95 ≤ 2 s):** falta rodar `seed_catalog_perf` e `scripts/homologacao/desempenho_catalogo.py` com o sistema no ar. Há apenas a garantia de que a listagem faz um número constante de consultas (`test_numero_de_consultas_nao_cresce_com_a_quantidade_de_itens`).
- **Responsividade a partir de 360 px:** falta rodar `scripts/homologacao/responsividade.mjs`. A leitura do código aponta dois pontos prováveis de falha de alvo de toque no formulário de doação (botões das etapas concluídas e caixa do termo), descritos em `homologacao.md`, seção 3.2.
- **Cadastro de doação com 80% em até 3 min:** exige sessões com pelo menos 10 pessoas; depende de gente, não de código.

## Aceitas no MVP

### 8. Publicação, preço e usuários só pelo Django Admin

Definir preço de venda e publicar item (UC03), criar técnicos e administradores e consultar a tabela de referência são feitos em `/admin/`. Desde a RH-18, o administrador acompanha a operação pelo site, em `/gestao/` (visão geral, doações, pedidos e Pix, movimentações de pontos), mas essas alterações ainda não têm tela no site. Ver [`area-admin.md`](area-admin.md).

### 9. Doador não cancela a própria doação

O modelo permite `Cadastrada → Cancelada`, mas não existe endpoint nem tela para isso (`donations/views.py` não trata cancelamento). O status só é alcançável por código.

### 10. Disponibilidade de 99% mensal

Exige acompanhamento depois do deploy e não pode ser comprovada em três dias (já previsto na tarefa).
