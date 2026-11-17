# Autenticação e permissões

Como o frontend autentica na API e como proteger novas views (RH-03).

## 1. Estratégia

**Sessão do Django com cookie + CSRF.** Sem JWT e sem tokens.

O Next.js encaminha `/api/*` para o Django (rewrite em `frontend/next.config.ts`), então frontend e API ficam na mesma origem e o cookie de sessão funciona sem CORS.

| Cookie | Para que serve | JavaScript lê? |
| --- | --- | --- |
| `sessionid` | Identifica o usuário logado | Não (`HttpOnly`) |
| `csrftoken` | Token anti-CSRF que o frontend reenvia no cabeçalho | Sim |

## 2. Endpoints

| Método | Rota | Login? | Resposta |
| --- | --- | --- | --- |
| GET | `/api/auth/csrf/` | Não | 204 e define o cookie `csrftoken` |
| POST | `/api/auth/register/` | Não | 201 com o usuário; já deixa logado |
| POST | `/api/auth/login/` | Não | 200 com o usuário |
| POST | `/api/auth/logout/` | Sim | 204 |
| GET | `/api/auth/me/` | Sim | 200 com `{id, email, name, role}` |

Corpo do cadastro:

```json
{"email": "ana@exemplo.com", "name": "Ana", "password": "...", "accept_privacy_terms": true}
```

Corpo do login:

```json
{"email": "ana@exemplo.com", "password": "..."}
```

Erros de validação voltam com **400** e as mensagens por campo. Erros que não pertencem a um campo (como login inválido) vêm em `non_field_errors`:

```json
{"email": ["Já existe um usuário com este e-mail."]}
{"non_field_errors": ["E-mail ou senha inválidos."]}
```

## 3. Como o frontend deve chamar a API

1. Antes do primeiro `POST`, chamar `GET /api/auth/csrf/`.
2. Em todo `POST`, `PUT`, `PATCH` ou `DELETE`, enviar o cabeçalho `X-CSRFToken` com o valor do cookie `csrftoken`.
3. Usar `credentials: "include"` no `fetch` para mandar os cookies.
4. Depois do login ou do cadastro, ler o `csrftoken` de novo: o Django troca o token ao autenticar.

Requisição sem token CSRF recebe **403** com uma página HTML do Django (não JSON). Isso indica bug no frontend, não erro do usuário.

## 4. Decisões

- **Sem login a resposta é 403, não 401.** Com autenticação por sessão, o DRF não tem cabeçalho `WWW-Authenticate` para enviar, então responde 403 tanto para "não logado" quanto para "sem permissão". O frontend descobre se há alguém logado pelo `GET /api/auth/me/`.
- **Somente sessão.** `BasicAuthentication` está desligada (`DEFAULT_AUTHENTICATION_CLASSES` no `settings.py`).
- **CSRF também no cadastro e no login.** A `SessionAuthentication` do DRF só confere CSRF de usuários já logados; as views de cadastro e login usam `csrf_protect` para evitar *login CSRF*.
- **Cadastro sempre cria `role=USER`.** O campo `role` enviado pelo cliente é ignorado. Técnicos e administradores são criados pelo `/admin`.
- **Cadastro já deixa o usuário logado**, sem pedir a senha de novo.
- **Login com mensagem genérica** ("E-mail ou senha inválidos.") para não revelar quais e-mails estão cadastrados. Usuário desativado (`is_active=False`) não consegue entrar.
- **Consentimento LGPD** (RF01, RNF09): o cadastro exige `accept_privacy_terms: true` e grava a data (do servidor) e a versão do termo (`PRIVACY_TERMS_VERSION` no `settings.py`). Ao mudar o texto do termo, aumente a versão.
- **`IsOwner` não abre exceção para administrador.** Suporte a dados de usuários é feito pelo `/admin`.
- Recuperação de senha (RF03) está fora do MVP.

## 5. Como proteger uma view nova

Toda view exige login por padrão (`IsAuthenticated`). Para liberar ou restringir:

```python
from accounts.permissions import IsOwner, IsPlatformAdmin, IsTechnician
from rest_framework.permissions import AllowAny

permission_classes = [AllowAny]         # pública (ex.: catálogo)
permission_classes = [IsTechnician]     # só técnico (laudo, triagem, reparo)
permission_classes = [IsPlatformAdmin]  # só administrador (preço, publicação)
```

**Dados de um usuário (doações, carteira, pedidos):** use as duas camadas.

```python
class DonationDetailView(RetrieveAPIView):
    permission_classes = [IsOwner]
    owner_field = "donor"  # campo que aponta para o usuário (padrão: "user")

    def get_queryset(self):
        # Defesa principal: só busca o que é do usuário. Objeto de outro = 404.
        return Donation.objects.filter(donor=self.request.user)
```

`IsOwner` só roda em views que chamam `get_object()` (as genéricas do DRF fazem isso) ou `self.check_object_permissions(request, obj)`. Numa `APIView` simples, chame `check_object_permissions` manualmente.

## 6. Configuração

| Variável | Padrão | Uso |
| --- | --- | --- |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | `http://localhost:3000` | Origens aceitas no CSRF, separadas por vírgula. Em produção, a URL HTTPS do frontend. |

## 7. Testes

`backend/accounts/tests.py` cobre:

- cadastro (válido, sem termo, e-mail repetido, senha fraca, sem CSRF, tentativa de escolher `role`);
- login, logout e `/me` (inclusive usuário desativado e acesso sem login);
- permissões por função passando pelo fluxo do DRF, com views de teste que usam `IsTechnician` e `IsPlatformAdmin`;
- `IsOwner` com objetos de outro usuário e campo de dono configurável.

```bash
docker compose run --rm api python manage.py test
```
