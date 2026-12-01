# Catálogo público de produtos (RH-10)

Listagem dos itens publicados, aberta a qualquer visitante (RF17). Busca, filtros, detalhes e estados de tela adicionais ainda estão em andamento nesta mesma tarefa. Os itens chegam ao catálogo pelo fluxo de [preços e publicação](precos-publicacao.md) e saem dele pelo fluxo de [pedidos e reserva](pedidos-reserva.md).

## 1. Regra de disponibilidade

Só aparece como disponível o item com status **No catálogo** (`LISTED`). Itens em estoque, reservados, vendidos, reciclados ou ainda em triagem ficam de fora. Quando uma reserva expira ou é cancelada, o item volta a `LISTED` e reaparece sozinho.

A regra está em um único lugar: `AVAILABLE_STATUSES` e `available_items()` em `laboratory/catalog_views.py`.

## 2. API

Rotas públicas, somente leitura, sem sessão nem CSRF.

| Método e rota | O que faz |
| --- | --- |
| `GET /api/catalog/items/` | Itens disponíveis, do mais recente ao mais antigo, paginados (12 por página; `?page_size=` até 48) |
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

A API não expõe preço sugerido, doação, apagamento de dados, histórico nem a descrição completa.

## 3. Decisões

- **Nome do produto.** O modelo `Item` não tem campo `name`. A listagem usa a primeira linha da `descrição` registrada na triagem, então o técnico deve começar a descrição pelo nome do produto. Se a equipe preferir um campo próprio, é uma migration em `laboratory` e o serializer passa a usar o campo.
- **Fotos.** As fotos de itens continuam em armazenamento privado, sem URL pública de arquivo. A API do catálogo as entrega só para itens publicados, com `Cache-Control: public, max-age=300`. As fotos enviadas pelo doador (`DonationPhoto`) seguem privadas.
- **Onde fica o código.** `laboratory/catalog_*.py`, porque o catálogo lê `Item` e a ordem de dependência dos apps (`modelo-dados.md`, seção 1) não permite que o app `catalog` importe `laboratory`.
- **Desempenho (RNF01).** A listagem faz três consultas, independentemente do número de itens (contagem, itens com categoria e fotos); `test_numero_de_consultas_nao_cresce_com_a_quantidade_de_itens` protege isso. A medição do p95 ≤ 2 s ainda precisa ser feita com dados reais.
- **Reservas vencidas.** A listagem não expira reservas. Um item com reserva vencida volta ao catálogo quando alguém abre o checkout dele ou quando o comando `expire_orders` roda (ver `pedidos-reserva.md`, seção 3).

## 4. Interface

`/catalogo/` é pública. O `proxy.ts` protege apenas `/painel/`.

- Grade responsiva: 1 coluna em 360 px, 2 a partir de 640 px, 3 a partir de 1024 px e 4 a partir de 1280 px.
- Cada card mostra foto (ou "Sem foto"), categoria, nome, nível de conservação com a descrição, preço e o botão **Comprar**, que leva ao resumo de compra em `/painel/compra/<id>/`. Visitantes sem login passam antes pelo login e voltam ao resumo.
- O componente está em `frontend/src/components/catalog/`.

## 5. Como testar

```bash
docker compose exec api python manage.py test laboratory.test_catalog
```

Para ver a tela, rode `docker compose exec api python manage.py seed_dev`, publique itens pelo `/admin/` (ver `precos-publicacao.md`) e abra `http://localhost:3000/catalogo/`.
