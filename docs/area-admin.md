# Área do administrador no site (RH-18)

> Situação: implementado no PR #76 (consultas, publicação pelo site e Meu perfil), entregue num PR só por decisão da equipe.

## Por quê

O administrador entrava no mesmo painel do doador: saldo de pontos, "Minhas doações" e "Você ainda não registrou doações". Tudo o que ele de fato faz ficava no Django Admin, uma ferramenta interna com outra aparência. O administrador precisa ver a operação e publicar itens pelo próprio site. A homologação mantém a faixa de demonstração e o Pix Sandbox.

## Objetivos

- Área própria em `/gestao/`, com barra lateral: Visão geral, Doações, Estoque e publicação, Pedidos e Pix, Movimentações de pontos, Meu perfil, Ver o site e Sair.
- Visão geral com:
  - faixa "precisa de você": itens para publicar, Pix aguardando pagamento e pagamentos para conferir;
  - quatro números do período: doações recebidas, itens vendidos, vendas pagas e pontos, com a variação em relação ao período anterior;
  - gráfico semanal de doações recebidas contra itens vendidos;
  - últimos pedidos;
  - onde estão os equipamentos agora.
- Doações, pedidos e movimentações de pontos de **todos** os usuários, com filtros, busca e detalhe.
- Publicar item com preço pelo site (UC03), com as mesmas regras do Django Admin.
- Depois de publicado: editar preço e textos públicos do anúncio, ou retirar o item do catálogo de volta ao estoque (RF21–22). Ver [precos-publicacao.md](precos-publicacao.md).
- Perfil: ver os dados, alterar o nome e a senha.
- Quem tem a função ADMIN e abre `/painel/` vai direto para `/gestao/`.

## Fora do escopo

- Usuários e funções, valores de referência e política de pontos continuam no Django Admin, em `/admin/`, sem atalho na barra.
- O administrador não faz triagem, laudo nem reparo (RN15): ele só lê essas informações.
- Pedidos e Pix são só consulta. Quem confirma ou expira um pagamento é o fluxo do Pix.
- Nenhuma tabela nova: os números saem dos dados que já são gravados.

## Regras que mudam de propósito

- Hoje nenhuma rota da API mostra dados de outro usuário, nem para o administrador (`autenticacao.md`, `carteira-pontos.md`). Passa a existir o prefixo `/api/admin/`, só com `IsPlatformAdmin`. As rotas atuais e a regra `IsOwner` não mudam.
- A área mostra só o que a operação precisa: nome e e-mail do doador e do comprador. Nada de dados bancários, que o sistema já não guarda.

## Abordagem

Uma única forma faz sentido: rotas DRF novas em um app `adminpanel` e páginas Next.js novas em `/gestao/`, reaproveitando os componentes de `components/ui.tsx`.

Alternativas descartadas:

- Estilizar o Django Admin: não resolve a cara de "outro sistema" e não traz o painel para o site.
- Abrir as rotas atuais para o administrador: afrouxa `IsOwner` em todo lugar e mistura duas regras de acesso.

## API: `/api/admin/`, somente leitura salvo onde indicado

| Rota | O que devolve |
| --- | --- |
| `GET overview/?days=30` | Pendências, números com o período anterior, 8 semanas de série, 5 últimos pedidos e contagem por etapa |
| `GET donations/?status=&search=&page=` | Lista paginada de doações, com o doador |
| `GET donations/<id>/` | Doação, doador e resumo dele, fotos, histórico, laudo (leitura), itens e crédito de pontos |
| `GET donations/<id>/photos/<photo>/` | Foto da doação para o administrador |
| `GET items/?status=&page=` | Itens por status; "para publicar" = em estoque e de nível publicável |
| `GET items/<id>/` | Item, laudo, fotos e preço sugerido |
| `POST items/<id>/publish/` | Publica: descrição e resumo públicos, preço e justificativa. Mesma lógica do `PublishItemForm` + `Item.change_status(LISTED)` |
| `POST items/<id>/listing/` | Altera preço e textos de item **No catálogo**: mesmos campos da publicação; justificativa se o preço novo diferir do sugerido; registra o que mudou no histórico |
| `POST items/<id>/unpublish/` | Retira do catálogo (`LISTED` → `IN_STOCK`) com motivo obrigatório; preço e textos ficam para a nova publicação |
| `GET orders/?status=&check=1&page=` | Pedidos; `check=1` junta os filtros de conciliação do Django Admin |
| `GET orders/<id>/` | Pedido, comprador, pagamentos e linha do tempo |
| `GET points/?kind=&search=&page=` | Extrato geral e os totais |

Perfil, para qualquer usuário logado: `PATCH /api/auth/me/` (nome) e `POST /api/auth/password/` (senha atual e nova, com os validadores do Django, mantendo a sessão).

## Telas

`/gestao/`, `/gestao/doacoes/` e `[id]`, `/gestao/estoque/` e `[id]` (com o formulário de publicação), `/gestao/pedidos/` e `[id]`, `/gestao/pontos/` e `/gestao/perfil/`.

- Por escolha minha, o detalhe abre numa página própria em vez do painel lateral das maquetes, para funcionar igual no celular.
- No celular, a barra lateral vira um menu aberto por botão.

## Segurança e testes

- Toda rota nova entra sozinha na varredura de `core/test_authorization.py`. O teste vai garantir: visitante 401/403, usuário e técnico 403, administrador 200.
- Testes por rota: filtros, números da visão geral, publicação com e sem justificativa, item que não pode ser publicado, troca de senha.
- Antes de cada commit rodo o mesmo que o CI: check, makemigrations, testes, eslint, build e tsc.

## Entrega

Um PR só (#76), em três partes:

1. API de leitura + Visão geral, Doações, Pedidos e Pix, Movimentações de pontos.
2. Publicação pelo site + Meu perfil.
3. Manter a faixa de demonstração enquanto houver dados fictícios e Pix Sandbox; redigir os textos públicos separadamente do laudo interno.

Ao final, atualizar `limitacoes-conhecidas.md` §8, `autenticacao.md` e `carteira-pontos.md`.
