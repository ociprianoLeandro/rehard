# Modelo de dados do reHard

Decisões de modelagem do backend (Django + PostgreSQL). Este documento é atualizado junto com as migrations: qualquer mudança de schema que altere uma decisão registrada aqui deve atualizar este arquivo no mesmo PR.

> O modelo de domínio (doações, laboratório, carteira, catálogo e pedidos) será documentado na próxima etapa. Esta versão cobre a estratégia de usuário e as regras de migrations.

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

## 5. Política de migrations

1. Cada mudança de model vem com sua migration no mesmo PR. A CI roda `makemigrations --check` e falha se faltar alguma.
2. Uma migration que já entrou em `develop` **nunca é editada**; correções viram uma nova migration.
3. Antes de abrir ou atualizar um PR, atualize a branch com `develop`. Se duas branches criarem migrations com o mesmo número no mesmo app, a que entrar depois apaga a sua e gera de novo com `makemigrations`.
4. Dados de referência necessários em qualquer ambiente (categorias, parâmetros de pontos) entram por *data migration* idempotente (`RunPython` com `update_or_create`).
5. Dados fictícios para desenvolvimento não entram em migrations; ficam em um comando de seed.
6. A CI aplica todas as migrations em um banco novo a cada PR, garantindo que `migrate` funcione sem ajustes manuais.

## 6. Banco local

O PostgreSQL roda no serviço `db` do Docker Compose. A API acessa o banco por `db:5432`; no host, ele fica em `127.0.0.1:5433` (configurável com `POSTGRES_HOST_PORT` no `.env`).

Para recriar o banco do zero (necessário quando a estratégia de usuário ou migrations já aplicadas mudarem):

```bash
docker compose down -v
docker compose up -d --build
docker compose exec api python manage.py migrate
```

O `down -v` apaga todos os dados locais.
