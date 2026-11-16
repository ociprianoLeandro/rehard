# Autenticação e sessão do reHard

Decisões de autenticação entre o frontend (Next.js) e o backend (Django). Este documento deve ser atualizado no mesmo PR que alterar qualquer decisão registrada aqui.

> Status: seções 1 a 4 e 6 descrevem o frontend. As seções 5 e 7 serão completadas com o backend (RH-03).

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
5. A tela `/painel/` consulta `/api/auth/me/` para saber quem está logado e qual é a função (`role`).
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
- Se o cookie `csrftoken` ainda não existe, o cliente chama `/api/auth/csrf/` antes de enviar o pedido.
- Respostas de erro viram `ApiError`, com o status e o corpo da resposta.

## 4. Proxy para a API

O navegador só conversa com `localhost:3000`. O `next.config.ts` repassa tudo que começa com `/api/` para o Django (`http://api:8000/api/...`). Por isso:

- Não é necessário configurar CORS.
- Os cookies de sessão e de CSRF funcionam como se frontend e API fossem o mesmo site.
- Com `trailingSlash: true`, toda URL de API termina com `/`.

## 5. Endpoints (contrato combinado; confirmar com o backend)

| Método e rota              | Entrada                                                                   | Saída                                                       |
| -------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/auth/csrf/`      | nada                                                                      | Define o cookie `csrftoken`                                 |
| `POST /api/auth/register/` | `name`, `email`, `password`, `privacy_consent`, `privacy_consent_version` | Dados do usuário (201) ou 400 com `{ campo: ["mensagem"] }` |
| `POST /api/auth/login/`    | `email`, `password`                                                       | Dados do usuário, ou 400/401                                |
| `POST /api/auth/logout/`   | nada                                                                      | 204                                                         |
| `GET /api/auth/me/`        | nada                                                                      | `name`, `email`, `role`, ou 401                             |

Pendente: confirmar os formatos e os códigos de erro com o backend.

## 6. Proteção de rotas

| Camada            | O que faz                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `proxy.ts` (Next) | Checagem otimista: se não há cookie `sessionid`, redireciona para `/login/`. Rotas cobertas: `/painel/` e subrotas |
| Páginas (cliente) | Se `/api/auth/me/` responder 401 ou 403, redirecionam para `/login/`                                               |
| Django (API)      | Decide o acesso de verdade, com 401 (sem login) e 403 (perfil errado)                                              |

O `proxy.ts` não é uma barreira de segurança: só evita mostrar uma tela privada vazia. Se o nome do cookie de sessão mudar (`SESSION_COOKIE_NAME`), o `proxy.ts` precisa ser atualizado.

## 7. Permissões por perfil

Pendente (backend): aplicar `IsAuthenticated`, `IsTechnician` e `IsPlatformAdmin` nas views e registrar aqui os testes de 401, 403, perfil correto e isolamento entre contas.
