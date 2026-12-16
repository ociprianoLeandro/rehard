# Preços de referência e publicação no catálogo (RH-09)

Manutenção da tabela de valores de referência por categoria e publicação de itens elegíveis no catálogo pelo Django Admin (RF14, RF21; RN06, RN12, RN13, RN14, RN16; UC03). O modelo de dados está em [`modelo-dados.md`](modelo-dados.md).

## 1. Fluxo

```
Em estoque (IN_STOCK) ──publicar (ADMIN)──▶ No catálogo (LISTED)
        ▲                                         │
        └──────── retirar do catálogo (ADMIN, motivo) ┘
```

1. O administrador acessa `/admin/catalog/category/` para cadastrar novos valores de referência (`ReferenceValue`) por categoria, informando o valor e a data de vigência (`valid_from`). Os registros anteriores permanecem como histórico somente leitura, e o autor (`created_by`) é gravado automaticamente.
2. Em `/admin/laboratory/item/`, o administrador visualiza os itens com categoria, nível de conservação, status, resumo do laudo técnico, situação de reparo e preço sugerido.
3. Selecionando um item **Em estoque** e executando a ação **Definir preço e publicar no catálogo**, o administrador confirma o preço sugerido ou informa um preço de venda diferente acompanhado de justificativa obrigatória.

4. Na área do administrador, em `/gestao/estoque/<id>/`, o mesmo item pode ser publicado pelo site. Depois de publicado, a página oferece **Editar anúncio** (preço, descrição e resumo públicos) e **Retirar do catálogo** (volta ao estoque com motivo obrigatório). Item reservado não pode ser alterado nem retirado: o preço está fixado no pedido em aberto.

## 2. Regras aplicadas

| Regra                                                                                                                      | Onde é garantida                                                               |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Apenas usuários com perfil `ADMIN` gerenciam valores de referência e executam a publicação                                 | `CategoryAdmin`, `ReferenceValueInline` e `ItemAdmin.publish_item`             |
| Valores de referência anteriores não são alterados nem excluídos (versionamento por `valid_from`)                          | `ReferenceValueInline` (`has_change_permission = False`, `can_delete = False`) |
| Apenas itens com status **Em estoque** (`IN_STOCK`) podem ser publicados                                                   | `ITEM_TRANSITIONS` em `laboratory.models`                                      |
| Itens nível D ou em reparo não podem ser publicados                                                                        | `ITEM_TRANSITIONS` e constraints do banco                                      |
| A doação do item precisa ter laudo técnico (`TechnicalReport`) registrado                                                  | `Item._check_business_rules`                                                   |
| Dispositivos de armazenamento (`requires_data_wipe=True`) exigem apagamento de dados registrado antes da publicação (RN13) | `Item._check_business_rules`                                                   |
| Preço de venda diferente do preço sugerido exige justificativa registrada no histórico de status (UC03)                    | `Item._check_business_rules` e `ItemStatusHistory`                             |
| Alterar item publicado: só **No catálogo**, só `ADMIN`; preço novo diferente do sugerido exige justificativa; histórico registra o que mudou | `Item.edit_listing`                                                            |
| Retirar do catálogo: só `ADMIN`, com motivo; item reservado não sai                                                        | `ITEM_TRANSITIONS` e `Item._check_business_rules`                              |

## 3. Como testar

```bash
docker compose exec api python manage.py test laboratory catalog
```

No navegador, rode `docker compose exec api python manage.py seed_dev`, acesse `http://localhost:8000/admin/` com `admin@example.com` (senha `rehard-dev-123`) e publique o item nível B que está **Em estoque**.
