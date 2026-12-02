# Catálogo público de produtos (RH-10)

Listagem, busca, filtros e detalhes dos itens publicados, abertos a qualquer visitante (RF17, RF18), que acompanham sozinhos o ciclo de vida da reserva. Os itens chegam ao catálogo pelo fluxo de [preços e publicação](precos-publicacao.md) e saem dele pelo fluxo de [pedidos e reserva](pedidos-reserva.md).

## 1. Regra de disponibilidade

Só aparece como disponível o item com status **No catálogo** (`LISTED`). Itens em estoque, em reparo, identificados, reservados, vendidos ou reciclados ficam de fora. Não há ação manual: o status do item é a única fonte.

| Situação do item | Listagem, busca, filtros e categorias | Detalhe | Foto |
| --- | --- | --- | --- |
| No catálogo | Aparece | 200, `available: true` | 200 |
| Reservado | Some | 200, `available: false` | 200 |
| Vendido, reciclado, em estoque, em reparo, identificado | Some | 404 | 404 |

O que acontece sozinho:

- **Reserva criada:** o item some das ofertas no mesmo instante, e o detalhe mostra "reservado".
- **Pedido cancelado ou reserva vencida:** o item volta a `LISTED` e reaparece (`orders.services`). Uma reserva vencida só é liberada quando alguém abre uma operação de pedido do item ou quando o comando `expire_orders` roda; até lá o item continua oculto (ver decisões).
- **Venda:** o item nunca volta ao catálogo.

A regra está em um único lugar, `laboratory/catalog_rules.py` (`AVAILABLE_STATUSES`, `DETAIL_VISIBLE_STATUSES`), usado por todas as rotas. As rotas de listagem, categorias e detalhe respondem com `Cache-Control: no-store`, para que nenhum cache mantenha um item já reservado nas ofertas. As fotos têm cache de 5 minutos.

## 2. API

Rotas públicas, somente leitura, sem sessão nem CSRF.

| Método e rota | O que faz |
| --- | --- |
| `GET /api/catalog/items/` | Itens disponíveis, do mais recente ao mais antigo, paginados (12 por página; `?page_size=` até 48). Aceita busca e filtros (seção 3) |
| `GET /api/catalog/categories/` | Categorias que têm itens disponíveis agora, com a quantidade (`slug`, `name`, `count`), em ordem alfabética |
| `GET /api/catalog/items/<item>/` | Detalhes de um item `No catálogo` ou `Reservado`, com `available: false` se reservado. Vendido, reciclado ou não publicado responde 404 |
| `GET /api/catalog/items/<item>/photos/<foto>/` | Foto de um item publicado (`No catálogo` ou `Reservado`). Outros status respondem 404 |

Cada item da listagem traz:

| Campo | Origem |
| --- | --- |
| `id` | `Item.id` |
| `name` | Primeira linha da descrição, com até 80 caracteres (ver decisão abaixo) |
| `category`, `category_slug` | Categoria do item |
| `price` | `Item.sale_price`, em reais com duas casas |
| `condition_level`, `condition_level_label` | Nível de conservação A–C e o rótulo, por exemplo `A: funcionando, pouco uso` |
| `photo_url` | Caminho da primeira foto, ou `null` se o item não tem foto |

O detalhe acrescenta:

| Campo | Origem |
| --- | --- |
| `description` | Descrição completa do item |
| `report` | Texto do laudo técnico da doação de origem (RF10). Partes recicladas e o nome do técnico não são expostos |
| `photos` | Caminhos de todas as fotos, na ordem de envio |
| `available` | `true` só para `No catálogo` |
| `requires_data_wipe`, `data_wiped` | Se a categoria exige apagamento seguro (RN13) e se ele foi registrado |

A API não expõe preço sugerido, doação, método de apagamento, histórico nem o status interno.

## 3. Busca e filtros

Todos os parâmetros são opcionais e se combinam com **E**; a paginação preserva os parâmetros nos links `next` e `previous`.

| Parâmetro | Efeito |
| --- | --- |
| `q` | Busca textual, até 100 caracteres. Cada palavra precisa aparecer na descrição ou no nome da categoria; maiúsculas e minúsculas não importam |
| `category` | Slug da categoria. Repetido (`?category=a&category=b`), vale qualquer uma |
| `condition` | Nível `A`, `B` ou `C`. Repetido, vale qualquer um. O nível D não é vendável (RN12), então é inválido aqui |
| `min_price`, `max_price` | Faixa do preço de venda, limites inclusivos, até duas casas decimais |

Parâmetros em branco são ignorados. Valor inválido responde **400** com a mensagem no campo (`min_price`, `condition`…), e preço mínimo maior que o máximo também. Categoria inexistente não é erro: devolve lista vazia. Os filtros só atuam sobre itens já disponíveis, então nunca revelam reservados, vendidos ou não publicados.

Adequações ao modelo: o `Item` não tem nome nem marca, então a busca olha a `descrição` e a categoria. A busca não ignora acentos (`memoria` não encontra `Memória`); isso pediria a extensão `unaccent` do PostgreSQL e uma migration, e fica como melhoria futura.

## 4. Decisões

- **Nome do produto.** O modelo `Item` não tem campo `name`. A listagem usa a primeira linha da `descrição` registrada na triagem, então o técnico deve começar a descrição pelo nome do produto. Se a equipe preferir um campo próprio, é uma migration em `laboratory` e o serializer passa a usar o campo.
- **Fotos.** As fotos de itens continuam em armazenamento privado, sem URL pública de arquivo. A API do catálogo as entrega só para itens publicados, com `Cache-Control: public, max-age=300`. As fotos enviadas pelo doador (`DonationPhoto`) seguem privadas.
- **Onde fica o código.** `laboratory/catalog_*.py`, porque o catálogo lê `Item` e a ordem de dependência dos apps (`modelo-dados.md`, seção 1) não permite que o app `catalog` importe `laboratory`.
- **Desempenho (RNF01).** A listagem faz três consultas, independentemente do número de itens (contagem, itens com categoria e fotos); `test_numero_de_consultas_nao_cresce_com_a_quantidade_de_itens` protege isso. A medição do p95 ≤ 2 s ainda precisa ser feita com dados reais.
- **Reservas vencidas.** A listagem não expira reservas. Um item com reserva vencida volta ao catálogo quando alguém abre o checkout dele ou quando o comando `expire_orders` roda (ver `pedidos-reserva.md`, seção 3).

## 5. Interface

`/catalogo/` é pública. O `proxy.ts` protege apenas `/painel/`.

- Busca e filtros ficam na URL (`/catalogo/?q=placa&condition=A&max_price=300&page=2`): o link pode ser compartilhado e o botão voltar do navegador funciona. O formulário aplica tudo de uma vez, com **Buscar** ou **Aplicar filtros**; **Limpar tudo** volta ao catálogo completo. Os filtros ficam recolhidos e abrem sozinhos quando há algum ativo.
- Estados da listagem, em `catalog-states.tsx`:

| Estado | Quando | O que o visitante vê |
| --- | --- | --- |
| Carregamento | Primeira carga e a cada troca de busca, filtro ou página | 8 cards de esqueleto na mesma grade, com "Carregando catálogo…" para leitores de tela. A animação respeita `prefers-reduced-motion` |
| Catálogo vazio | Nenhum item à venda e nenhuma busca ou filtro ativo | "Nenhum produto disponível agora", com a explicação do caminho até o catálogo e o botão **Quero doar** |
| Nenhum resultado | Busca ou filtros sem item correspondente | "Nenhum produto encontrado", os filtros aplicados como chips removíveis e o botão **Limpar busca e filtros** |
| Erro | Falha de rede, página inexistente ou filtro inválido na URL | Mensagem da API, **Tentar novamente** e **Ver todo o catálogo** |

  Com resultados, os filtros ativos também aparecem como chips acima da contagem; cada chip remove só aquele filtro. A página de detalhe tem esqueleto de carregamento, aviso de produto indisponível e erro com nova tentativa.
- Grade responsiva: 1 coluna em 360 px, 2 a partir de 640 px, 3 a partir de 1024 px e 4 a partir de 1280 px.
- Cada card mostra foto (ou "Sem foto"), categoria, nome, nível de conservação com a descrição, preço e o botão **Ver detalhes**. Foto e nome também levam ao detalhe.
- `/catalogo/<id>/` mostra galeria de fotos com miniaturas, preço, nível de conservação, descrição, laudo técnico e informações (categoria, conservação e apagamento seguro de dados). O botão **Comprar** leva ao resumo em `/painel/compra/<id>/`; visitantes sem login passam antes pelo login e voltam ao resumo. Item reservado mostra um aviso no lugar do botão, e item que saiu do catálogo mostra "Produto indisponível".
- Os componentes estão em `frontend/src/components/catalog/`.

## 6. Como testar

```bash
docker compose exec api python manage.py test laboratory.test_catalog orders.test_catalog_visibility
```

Para ver a tela, rode `docker compose exec api python manage.py seed_dev`, publique itens pelo `/admin/` (ver `precos-publicacao.md`) e abra `http://localhost:3000/catalogo/`.
