# Modelo de dados do reHard

Decisões de modelagem do backend (Django + PostgreSQL). Este documento é atualizado junto com as migrations: qualquer mudança de schema que altere uma decisão registrada aqui deve atualizar este arquivo no mesmo PR.

> Referências entre parênteses (RF, RN, RNF, seções) apontam para o documento de requisitos do reHard.

## 1. Apps Django

| App | Responsabilidade |
| --- | --- |
| `accounts` | Usuários, funções e permissões |
| `catalog` | Categorias, tabela de valores de referência e parâmetros de pontos |
| `donations` | Doações, fotos e histórico de status |
| `laboratory` | Laudos, itens, reparo e reciclagem |
| `orders` | Pedidos (reserva) e pagamentos Pix |
| `wallet` | Carteira e extrato de pontos |

Dependências entre apps seguem uma única direção, para evitar ciclos de migrations:

```
accounts ← catalog ← donations ← laboratory ← orders ← wallet
```

Um app só pode referenciar models dos apps à sua esquerda.

## 2. Estratégia de usuário

**Decisão:** usuário customizado `accounts.User` (`AUTH_USER_MODEL = "accounts.User"`), definido antes de qualquer outra migration do projeto.

| Aspecto | Decisão |
| --- | --- |
| Base | `AbstractUser`, sem `username`, `first_name` e `last_name` |
| Login | Por e-mail (`USERNAME_FIELD = "email"`), RF02 |
| Nome | Campo único `name`, conforme RF01 |
| E-mail | Sempre salvo sem espaços e em minúsculas (no manager e no `save()`); o login não diferencia maiúsculas |
| Unicidade | `unique=True` + índice único em `Lower(email)`: o banco barra duplicatas mesmo em gravações que não passam pelo `save()` |
| Senha | Hash padrão do Django (RNF05) |
| Consentimento LGPD | `privacy_consent_at` e `privacy_consent_version` (RF01, RNF09). Nulos apenas em contas criadas por linha de comando; o endpoint de cadastro deve exigi-los |

**Ao referenciar usuário em outros models**, use sempre `settings.AUTH_USER_MODEL`, nunca `auth.User`:

```python
from django.conf import settings

donor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
```

## 3. Funções e permissões

O campo `User.role` define a função do usuário na plataforma (seção 3.2 dos requisitos):

| Valor | Função | Pode |
| --- | --- | --- |
| `USER` | Usuário | Doar, acompanhar doações, consultar carteira e comprar |
| `TECHNICIAN` | Técnico | Registrar recebimento, laudo, itens, reparo e reciclagem |
| `ADMIN` | Administrador | Definir preço, publicar, manter tabela de referência, estoque e usuários |

Regras:

- As permissões são verificadas **no backend**, com as classes de `accounts/permissions.py` (`IsTechnician`, `IsPlatformAdmin`). O frontend apenas esconde opções (RNF06, RN15).
- O DRF nega acesso por padrão (`IsAuthenticated`); cada view libera explicitamente o que for público.
- O banco aceita apenas os três valores de `role` (`CheckConstraint`), e todo superusuário é `ADMIN`.
- `is_staff` libera somente o painel `/admin` do Django, que é uma ferramenta interna. Ele não representa a função de administrador do reHard.
- `createsuperuser` cria um usuário `ADMIN`; nenhum ajuste manual no painel é necessário.

Endpoints de autenticação, uso de CSRF pelo frontend e como proteger novas views: ver [`autenticacao.md`](autenticacao.md).

## 4. Convenções de modelagem

- **Valores monetários** usam `DecimalField` (`numeric` no PostgreSQL), nunca `FloatField`. O teste `core.tests.SchemaPolicyTests` falha se algum `FloatField` for criado.
- **Regras críticas** (unicidade, valores válidos, saldos não negativos) são garantidas por constraints no banco, além da validação na aplicação.
- **Pontos** são números inteiros (`PositiveIntegerField`/`IntegerField`); só a conversão de pontos para reais usa `Decimal`.
- **Status** são `TextChoices` com valores em inglês e rótulos em português; o banco aceita apenas os valores listados (`CheckConstraint`).
- **Exclusões:** registros de domínio e usuários usam `on_delete=PROTECT`; não se apaga uma doação, item, pedido ou usuário com histórico. Usuários são desativados (`is_active=False`). Apenas fotos são removidas em cascata.
- **Datas de criação e atualização:** models principais herdam `core.models.TimeStampedModel`.

## 5. Diagrama entidade-relacionamento

```mermaid
erDiagram
    USER ||--o{ DONATION : "doa"
    USER ||--o| WALLET : "possui"
    USER ||--o{ ORDER : "compra"
    CATEGORY ||--o{ REFERENCE_VALUE : "tem histórico de"
    CATEGORY ||--o{ DONATION : "classifica"
    CATEGORY ||--o{ ITEM : "classifica"
    DONATION ||--o{ DONATION_PHOTO : "tem"
    DONATION ||--o{ DONATION_STATUS_HISTORY : "registra"
    DONATION ||--o| TECHNICAL_REPORT : "recebe laudo"
    DONATION ||--o{ ITEM : "gera"
    DONATION ||--o{ RECYCLING_RECORD : "envia à reciclagem"
    ITEM ||--o{ ITEM_PHOTO : "tem"
    ITEM ||--o{ ITEM_STATUS_HISTORY : "registra"
    ITEM ||--o{ REPAIR_UPDATE : "tem andamento"
    ITEM |o--o| RECYCLING_RECORD : "reciclado em"
    ITEM ||--o{ ORDER : "é comprado em"
    ORDER ||--o{ PAYMENT : "é pago por"
    WALLET ||--o{ POINT_TRANSACTION : "movimenta"
    DONATION |o--o| POINT_TRANSACTION : "gera crédito"
    ORDER |o--o| POINT_TRANSACTION : "gera débito"
```

`POINTS_POLICY` (parâmetros da seção 6.1) não se relaciona com outras tabelas: é consultada pela política vigente na data.

## 6. Entidades

| App | Model | Papel | Requisitos |
| --- | --- | --- | --- |
| `catalog` | `Category` | Categoria de equipamento e de item; indica se exige apagamento de dados | RF04, RF11, RN13 |
| `catalog` | `ReferenceValue` | Valor de referência em R$ por categoria, com vigência (`valid_from`); alterar = criar novo registro | RF21 |
| `catalog` | `PointsPolicy` | Pontos base, valor do ponto, limite de desconto, percentuais A–D e prazo da reserva, com vigência | 6.1, RN10, RN18 |
| `donations` | `Donation` | Equipamento doado: categoria, descrição, defeito, condição declarada, termo aceito, estimativa e recebimento | RF04–RF09 |
| `donations` | `DonationPhoto` | Fotos enviadas pelo doador | RF04 |
| `donations` | `DonationStatusHistory` | Cada mudança de status, com autor e observação | RF08 |
| `laboratory` | `TechnicalReport` | Laudo do equipamento, um por doação | RF10 |
| `laboratory` | `Item` | Peça ou equipamento aproveitado: nível A–D, status, preço sugerido, preço de venda e apagamento de dados | RF11, RN06, RN13 |
| `laboratory` | `ItemPhoto` | Fotos do item | RF11 |
| `laboratory` | `ItemStatusHistory` | Cada mudança de status do item; guarda a justificativa de preço | 6.3.2, UC03 |
| `laboratory` | `RepairUpdate` | Andamento do reparo | RF12 |
| `laboratory` | `RecyclingRecord` | Envio à reciclagem de equipamento, partes ou item | RF13 |
| `orders` | `Order` | Compra de um item; enquanto aguarda o Pix, é a própria reserva | RF19, RF20, RN18 |
| `orders` | `Payment` | Cobrança Pix no provedor (Asaas); sem dados bancários | RN17, RNF07 |
| `wallet` | `Wallet` | Saldo de pontos do usuário (cache do extrato) | RF15, RN11 |
| `wallet` | `PointTransaction` | Extrato imutável: crédito por doação e débito por compra | RF14, RF16, RN16 |

**Valores gravados no momento do fato:** `Item.suggested_price` (na triagem), `Order.item_price` (na compra) e `PointTransaction.balance_after` não mudam se a referência, o preço ou o saldo mudarem depois.

## 7. Ciclos de vida

O status só deve ser alterado por `Donation.change_status()` e `Item.change_status()`. Esses métodos bloqueiam a linha (`SELECT ... FOR UPDATE`), validam a transição e gravam o histórico na mesma transação. No `/admin`, o status é somente leitura. A criação já grava a primeira entrada do histórico.

### 7.1 Doação (seção 6.3.1)

| Status | Valor | Próximos |
| --- | --- | --- |
| Cadastrada | `REGISTERED` | Recebida, Cancelada |
| Recebida | `RECEIVED` | Em triagem |
| Em triagem | `IN_TRIAGE` | Concluída, Reciclada |
| Concluída · Reciclada · Cancelada | `COMPLETED` · `RECYCLED` · `CANCELLED` | finais |

Ao passar para Recebida, `received_at` e `received_by` são preenchidos; a partir daí a doação não pode ser cancelada (RN03, RN04).

### 7.2 Item (seção 6.3.2)

| Status | Valor | Próximos |
| --- | --- | --- |
| Identificado | `IDENTIFIED` | A/B → Em estoque · C → Em reparo · D → Reciclado |
| Em reparo | `IN_REPAIR` | Em estoque, Reciclado |
| Em estoque | `IN_STOCK` | No catálogo |
| No catálogo | `LISTED` | Reservado, Em estoque (retirada pelo administrador, com motivo) |
| Reservado | `RESERVED` | Vendido (Pix confirmado), No catálogo (reserva expirada) |
| Vendido · Reciclado | `SOLD` · `RECYCLED` | finais |

Regras adicionais validadas em `change_status()`:

- saindo de Identificado, o destino é obrigatório conforme o nível (RN12, RN14);
- publicar exige `sale_price` (RN15, UC03);
- retirar do catálogo (`LISTED` → `IN_STOCK`) só pelo administrador e com motivo no histórico;
- alterar preço ou textos de item publicado usa `Item.edit_listing()`: só em `LISTED`, só pelo administrador, com justificativa se o preço novo diferir do sugerido, e grava uma linha `LISTED → LISTED` no histórico.
- publicar ou reciclar item de categoria com `requires_data_wipe` exige `data_wiped_at` (RN13).

## 8. Regras garantidas no banco

| Regra | Constraint |
| --- | --- |
| Recebimento registrado só em doações recebidas (RN03) | `donations_donation_receipt_matches_status` |
| Um laudo por doação (RF10) | `OneToOne` em `TechnicalReport.donation` |
| Item publicado, reservado ou vendido tem preço de venda | `laboratory_item_priced_when_listed` |
| Nível D só pode estar Identificado ou Reciclado (RN14) | `laboratory_item_level_d_not_sellable` |
| Uma reserva ativa por item (RN18) | `orders_order_one_pending_per_item` |
| Um item vendido uma única vez | `orders_order_one_paid_per_item` |
| Um pedido pendente por comprador (decisão 3 da seção 9) | `orders_order_one_pending_per_buyer` |
| Total = preço − desconto; desconto ≤ preço; desconto só com pontos | `orders_order_total_consistent`, `orders_order_discount_within_price`, `orders_order_points_match_discount` |
| Mesma cobrança Pix não registrada duas vezes | `orders_payment_unique_external_id` |
| Saldo de pontos nunca negativo (RN11) | `wallet_wallet_balance_non_negative` |
| Um crédito por doação (RN07, RN08) | `wallet_pointtransaction_one_credit_per_donation` |
| Extrato imutável (RN16, RNF08) | trigger `wallet_pointtransaction_immutable` (bloqueia `UPDATE` e `DELETE`) |
| Status e níveis válidos | `*_status_valid`, `laboratory_item_condition_level_valid` |

O limite de 30% de desconto (RN10) depende de `PointsPolicy` e é validado pela aplicação, não por constraint.

## 9. Decisões de modelagem

Pontos que o documento de requisitos deixa em aberto ou em que duas seções divergem. As decisões abaixo foram tomadas pela equipe na RH-02 e estão implementadas. Mudanças devem ser combinadas com a equipe e registradas aqui.

| # | Questão | Decisão |
| --- | --- | --- |
| 1 | Estimativa de pontos na versão 1.0 (RF06) | 50 pontos base + valor de referência da categoria × percentual do nível B (`PointsPolicy.estimate_donation_points`). Ex.: notebook (R$ 800) = 50 + 400 = 450 pontos |
| 2 | Arredondamento dos pontos | A soma dos preços sugeridos é arredondada para o real mais próximo, com meio real para cima: R$ 199,90 rende 200 pontos (`PointsPolicy.donation_points`) |
| 3 | Mesmos pontos em duas compras abertas | No máximo um pedido aguardando pagamento por comprador: é preciso pagar ou deixar expirar a primeira compra antes de iniciar outra (`orders_order_one_pending_per_buyer`) |
| 4 | Item C cujo reparo falha | Vai para Reciclado; os pontos creditados na triagem não são estornados |
| 5 | Item de nível D conta como aproveitado? | Não. Doação só com itens D termina como Reciclada, com os pontos base (6.3.1, UC02) |
| 6 | Administrador pode agir como técnico? | Não. Segue a RN15: o administrador não registra laudo nem itens e o técnico não define preço (`IsTechnician` e `IsPlatformAdmin` são exclusivas) |
| 7 | Status Identificado (6.3.2 × UC02) | O item é criado como Identificado e, na mesma triagem, movido para o destino do seu nível. O histórico mostra as duas etapas (6.3.2); para o usuário, o efeito é o descrito no UC02 |
| 8 | Categorias e valores de referência | Lista e valores em R$ confirmados pela equipe, carregados pela migration `catalog.0002_initial_data` (tabela abaixo) |

Categorias iniciais:

| Categoria | Referência (R$) | Exige apagamento de dados |
| --- | ---: | :---: |
| Notebook | 800,00 | Sim |
| Computador desktop | 600,00 | Sim |
| Monitor | 250,00 | Não |
| Placa de vídeo | 500,00 | Não |
| Placa-mãe | 200,00 | Não |
| Processador | 250,00 | Não |
| Memória RAM | 80,00 | Não |
| HD | 60,00 | Sim |
| SSD | 120,00 | Sim |
| Fonte de alimentação | 100,00 | Não |
| Periféricos | 40,00 | Não |

Os parâmetros da política de pontos (pontos base, valor do ponto, limite de desconto e percentuais por nível) seguem a seção 6.1 e podem ser ajustados com o laboratório cadastrando uma nova `PointsPolicy`.

## 10. Política de migrations

1. Cada mudança de model vem com sua migration no mesmo PR. A CI roda `makemigrations --check` e falha se faltar alguma.
2. Uma migration que já entrou em `develop` **nunca é editada**; correções viram uma nova migration.
3. Antes de abrir ou atualizar um PR, atualize a branch com `develop`. Se duas branches criarem migrations com o mesmo número no mesmo app, a que entrar depois apaga a sua e gera de novo com `makemigrations`.
4. Dados de referência necessários em qualquer ambiente (categorias, parâmetros de pontos) entram por *data migration* idempotente (`RunPython`), como `catalog.0002_initial_data`. Para mudar um valor depois, crie um novo registro (`ReferenceValue`, `PointsPolicy`) pela aplicação ou por nova data migration; não edite a migration existente.
5. Dados fictícios para desenvolvimento não entram em migrations; ficam no comando `seed_dev`.
6. A CI aplica todas as migrations em um banco novo a cada PR, garantindo que `migrate` funcione sem ajustes manuais.
7. Cada app só referencia models dos apps anteriores na ordem da seção 1. Se um novo relacionamento exigir o sentido contrário, discuta com a equipe antes de criar a migration.

### Dados de desenvolvimento

```bash
docker compose exec api python manage.py seed_dev
```

Só roda com `DJANGO_DEBUG=1` e não duplica dados se executado de novo. Cria:

- usuários `admin@example.com`, `tecnico@example.com`, `doador@example.com` e `comprador@example.com` (senha padrão `rehard-dev-123`, alterável com `--password`);
- uma doação Cadastrada;
- uma doação Concluída com laudo e quatro itens (A no catálogo, B em estoque, C em reparo, D reciclado) e 455 pontos creditados ao doador.

Nos testes, use as funções de `core/factories.py`.

## 11. Banco local

O PostgreSQL roda no serviço `db` do Docker Compose. A API acessa o banco por `db:5432`; no host, ele fica em `127.0.0.1:5433` (configurável com `POSTGRES_HOST_PORT` no `.env`).

Para recriar o banco do zero (necessário quando a estratégia de usuário ou migrations já aplicadas mudarem):

```bash
docker compose down -v
docker compose up -d --build
docker compose exec api python manage.py migrate
```

O `down -v` apaga todos os dados locais.

## 12. API de reparo e reciclagem (RF12, RF13)

Rotas em `/api/laboratory/`, todas exclusivas do técnico (`IsTechnician`; administrador e usuário comum recebem 403). As regras ficam em `Item.change_status()`; as views só validam a entrada e devolvem 400 com `{"detail": ...}` quando o domínio recusa.

| Método e rota | O que faz |
| --- | --- |
| `GET items/?status=IN_REPAIR` | Lista itens para o painel técnico (sem preço de venda) |
| `GET items/<id>/` | Detalhe com andamento do reparo, histórico de status e registro de reciclagem |
| `POST items/<id>/repair-updates/` `{note}` | Andamento de item em reparo |
| `POST items/<id>/complete-repair/` `{note}` | Reparo concluído: Em reparo → Em estoque |
| `POST items/<id>/unviable-repair/` `{note}` | Reparo inviável: Em reparo → Reciclado, com registro de reciclagem |
| `POST items/<id>/recycle/` `{description, recycled_at?}` | Envia à reciclagem item D (ou C em reparo); data padrão é agora e não pode ser futura |
| `POST items/<id>/data-wipe/` `{notes}` | Registra o apagamento seguro (RN13), uma única vez, só em categorias que exigem |
| `POST donations/<id>/recycling-records/` `{description, recycled_at?}` | Reciclagem de equipamento ou partes sem item; doação precisa estar em triagem |

Decisões a confirmar com a equipe:

- O autor do apagamento seguro fica no histórico do item (entrada com status anterior igual ao novo), sem campo novo no banco.
- Reparo inviável e reciclagem de item gravam `RecyclingRecord` e a mudança de status na mesma transação; se faltar o apagamento (RN13), nada é gravado.
- Exibir o apagamento no laudo (RF10) depende da API do laudo (RH-06); o dado já está em `data_wiped_at` e `data_wipe_notes` do item.
