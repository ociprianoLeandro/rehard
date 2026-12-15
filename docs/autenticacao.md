# Autenticação e sessão do reHard

Decisões de autenticação entre o frontend (Next.js) e o backend (Django) (RH-03). Este documento deve ser atualizado no mesmo PR que alterar qualquer decisão registrada aqui.

## 1. Visão geral

| Aspecto              | Decisão                                                           |
| -------------------- | ----------------------------------------------------------------- |
| Estratégia           | Sessão com cookie, gerenciada pelo Django (sem JWT)               |
| Quem autentica       | O Django. O Next.js não guarda senha nem cria sessão              |
| Proteção contra CSRF | Token `csrftoken` enviado no cabeçalho `X-CSRFToken`              |
| Senha                | Hash padrão do Django (RNF05)                                     |
| Autorização          | Sempre no backend; o frontend apenas esconde opções (RNF06, RN15) |

## 2. Fluxo de cadastro e login

1. A pessoa preenche o formulário em `/cadastro/` e aceita o termo de consentimento (RF01, RNF09).
2. O frontend envia os dados para a API. Se houver erro de validação, a API responde 400 e a tela mostra a mensagem em cada campo.
3. No login (`/login/`), o frontend envia e-mail e senha. Se estiverem corretos, o Django cria a sessão e devolve o cookie `sessionid`.
4. A partir daí o navegador envia o cookie automaticamente em todos os pedidos.
5. A tela `/painel/` consulta `/api/auth/me/` para saber quem está logado e qual é a função (`role`). Quando a autenticação começou ao abrir uma rota protegida, a tela retorna ao destino validado no painel.
6. No logout, a sessão é encerrada no Django e a pessoa volta para `/login/`.

O e-mail não diferencia maiúsculas de minúsculas: o backend o grava em minúsculas (ver `docs/modelo-dados.md`).

## 3. Cookies e CSRF

| Cookie      | Quem cria                    | Para que serve                              | O JavaScript lê? |
| ----------- | ---------------------------- | ------------------------------------------- | ---------------- |
| `sessionid` | Django, no login             | Identifica a sessão da pessoa               | Não (`HttpOnly`) |
| `csrftoken` | Django, em `/api/auth/csrf/` | Segunda prova nos pedidos que alteram dados | Sim              |

Regras do cliente (`frontend/src/lib/api.ts`):

- Todo pedido envia os cookies (`credentials: "same-origin"`).
- Pedidos diferentes de GET, HEAD e OPTIONS enviam o cabeçalho `X-CSRFToken` com o valor do cookie `csrftoken`.
- O cliente serializa corpos de requisição em JSON por padrão. Para `FormData`, o navegador envia o corpo e o cabeçalho `Content-Type` com o separador multipart.
- Se o cookie `csrftoken` ainda não existe, o cliente chama `/api/auth/csrf/` antes de enviar o pedido.
- O Django troca o `csrftoken` no login e no cadastro; como o cliente lê o cookie a cada pedido, sempre envia o valor atual.
- Respostas de erro viram `ApiError`, com o status e o corpo da resposta.

Pedido sem token CSRF recebe **403** com uma página HTML do Django (não JSON). Isso indica bug no frontend, não erro do usuário.

No backend, a `SessionAuthentication` do DRF só confere CSRF de quem já está logado. Por isso as views de cadastro e login usam `csrf_protect`, o que evita *login CSRF*.

## 4. Proxy para a API

No desenvolvimento padrão, o navegador só conversa com `localhost:3000`. O `next.config.ts` repassa `/api/` para o endereço `API_INTERNAL_URL`, com padrão `http://api:8000`. Por isso:

- Não é necessário configurar CORS.
- Os cookies de sessão e de CSRF funcionam como se frontend e API fossem o mesmo site.
- Com `trailingSlash: true`, toda URL de API termina com `/`.
- O Django precisa aceitar a origem do frontend no CSRF: variável `DJANGO_CSRF_TRUSTED_ORIGINS` (padrão `http://localhost:3000`; em produção, a URL HTTPS do frontend).

## 5. Endpoints

| Método e rota              | Login? | Entrada                                                                   | Saída                                         |
| -------------------------- | ------ | ------------------------------------------------------------------------- | --------------------------------------------- |
| `GET /api/auth/csrf/`      | Não    | nada                                                                      | 204 e define o cookie `csrftoken`             |
| `POST /api/auth/register/` | Não    | `name`, `email`, `password`, `privacy_consent`, `privacy_consent_version` | 201 com o usuário (já logado), ou 400         |
| `POST /api/auth/login/`    | Não    | `email`, `password`                                                       | 200 com o usuário, ou 400                     |
| `POST /api/auth/logout/`   | Sim    | nada                                                                      | 204                                           |
| `GET /api/auth/me/`        | Sim    | nada                                                                      | 200 com `id`, `name`, `email`, `role`, ou 403 |

Sobre o consentimento no cadastro:

- `privacy_consent` precisa ser `true`.
- `privacy_consent_version` (opcional) é a versão do termo que a tela mostrou. Se vier, precisa ser igual a `PRIVACY_TERMS_VERSION` do backend; se for diferente, a API responde 400 com o erro em `privacy_consent` ("O termo foi atualizado..."). A versão gravada é sempre a do servidor.
- A constante `CONSENT_VERSION` em `frontend/src/app/cadastro/page.tsx` deve acompanhar `PRIVACY_TERMS_VERSION`.
- Após o cadastro a pessoa já está logada, e a tela redireciona para `/painel/`.

Erros de validação voltam com **400** e as mensagens por campo. Erros que não pertencem a um campo (como login inválido) vêm em `non_field_errors`:

```json
{"email": ["Já existe um usuário com este e-mail."]}
{"non_field_errors": ["E-mail ou senha inválidos."]}
```

### Validação do e-mail

O cadastro (`RegisterSerializer`) e o formulário de usuário do `/admin` só aceitam um e-mail **possível**. Nenhuma mensagem é enviada: não há confirmação por SMTP nem link de ativação. A regra fica em `backend/accounts/email_domains.py` e roda nesta ordem:

1. **Formato.** Precisa ter algo antes do `@` e um domínio com ponto.
2. **Erro de digitação.** Uma lista curta de domínios trocados (`gmail.co`, `gmial.com`, `hotmial.com`, `outlok.com`...) é recusada com sugestão: "Você quis dizer ana@gmail.com?". Alguns desses domínios existem e têm servidor de e-mail de terceiros, por isso a consulta DNS sozinha não basta.
3. **Domínio reservado.** `example.com`, `example.net`, `example.org` e os finais `.test`, `.example`, `.invalid` e `.localhost` são recusados, a não ser com `EMAIL_ALLOW_TEST_DOMAINS=1`.
4. **Consulta DNS** (dnspython, até 3 segundos). Recusa domínio inexistente (NXDOMAIN) e domínio que não recebe e-mail (MX nulo `0 .`, ou sem MX, A e AAAA). Se o DNS não responder (tempo esgotado, servidor fora), o cadastro é aceito e o caso vai para o log como aviso: uma falha de rede não pode bloquear quem tem e-mail válido.

O erro aparece no campo `email`, como os demais:

```json
{"email": ["Este e-mail parece ter um erro de digitação. Você quis dizer ana@gmail.com?"]}
{"email": ["O domínio exemplo-inexistente.com.br não existe. Confira o e-mail."]}
```

No `/admin`, a validação só roda ao criar um usuário ou ao trocar o e-mail. Editar o nome ou a função de um cadastro antigo não revalida o e-mail que já estava lá.

| Variável                   | Padrão | Uso                                                                                                    |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| `EMAIL_DOMAIN_CHECK`       | `1`    | `0` desliga a consulta DNS; formato, erros de digitação e domínios reservados continuam valendo.       |
| `EMAIL_ALLOW_TEST_DOMAINS` | `0`    | `1` aceita domínios reservados. Ligado no `compose.yaml`, no QA (`compose.qa-e2e.yaml`) e no CI. Nunca em produção. |

Limite: a regra prova que o domínio recebe e-mail, não que a caixa existe. `ana@gmail.com` e `naoexiste123@gmail.com` passam do mesmo jeito.

## 6. Proteção de rotas

| Camada            | O que faz                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `proxy.ts` (Next) | Sem cookie `sessionid`, redireciona para `/login/` com `next`. O retorno após autenticação aceita um caminho interno de `/painel/` ou suas subrotas. |
| Páginas (cliente) | Se `/api/auth/me/` responder 401 ou 403, redirecionam para `/login/`                                               |
| Django (API)      | Decide o acesso de verdade, com 403 (sem login ou perfil errado)                                                   |

O `proxy.ts` não é uma barreira de segurança: só evita mostrar uma tela privada vazia. Se o nome do cookie de sessão mudar (`SESSION_COOKIE_NAME`), o `proxy.ts` precisa ser atualizado.

**Por que 403 e não 401 sem login:** com autenticação por sessão, o DRF não tem cabeçalho `WWW-Authenticate` para enviar, então responde 403 tanto para "não logado" quanto para "sem permissão". O frontend descobre se há alguém logado pelo `GET /api/auth/me/`.

## 7. Permissões por perfil

Toda view da API exige login por padrão (`IsAuthenticated` no `settings.py`) e só aceita autenticação por sessão (`BasicAuthentication` desligada). Para liberar ou restringir:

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

## 8. Decisões do backend

- **Cadastro sempre cria `role=USER`.** O campo `role` enviado pelo cliente é ignorado. Técnicos e administradores são criados pelo `/admin`.
- **Login com mensagem genérica** ("E-mail ou senha inválidos.") para não revelar quais e-mails estão cadastrados. Usuário desativado (`is_active=False`) não consegue entrar.
- **Consentimento LGPD** (RF01, RNF09): o cadastro exige o aceite do termo e grava a data (do servidor) e a versão do termo (`PRIVACY_TERMS_VERSION` no `settings.py`). Ao mudar o texto do termo, aumente a versão.
- **`IsOwner` não abre exceção para administrador.** As rotas de cada dono seguem fechadas a ele. Para ver dados de todos, o administrador usa as rotas próprias em `/api/admin/` (`IsPlatformAdmin`, só leitura; ver [`area-admin.md`](area-admin.md)) ou o `/admin`.
- Recuperação de senha (RF03) está fora do MVP.

## 9. Testes

`backend/accounts/tests.py` cobre:

- cadastro (válido, sem termo, e-mail repetido, e-mail com erro de digitação ou domínio sem correio, senha fraca, sem CSRF, tentativa de escolher `role`);
- login, logout e `/me` (inclusive usuário desativado e acesso sem login);
- permissões por função passando pelo fluxo do DRF, com views de teste que usam `IsTechnician` e `IsPlatformAdmin`;
- `IsOwner` com objetos de outro usuário e campo de dono configurável.

`backend/accounts/test_email_domains.py` cobre as regras do e-mail com o DNS simulado: os testes não dependem de rede.

```bash
docker compose run --rm api python manage.py test
```
