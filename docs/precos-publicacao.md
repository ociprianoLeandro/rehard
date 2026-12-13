# Preços de referência e publicação no catálogo (RH-09)

Manutenção da tabela de valores de referência por categoria e publicação de itens elegíveis no catálogo pelo Django Admin (RF14, RF21; RN06, RN12, RN13, RN14, RN16; UC03). O modelo de dados está em [`modelo-dados.md`](modelo-dados.md).

## 1. Fluxo

```
Em estoque (IN_STOCK) ──publish_item (ADMIN)──▶ No catálogo (LISTED)
```

1. O administrador acessa `/admin/catalog/category/` para cadastrar novos valores de referência (`ReferenceValue`) por categoria, informando o valor e a data de vigência (`valid_from`). Os registros anteriores permanecem como histórico somente leitura, e o autor (`created_by`) é gravado automaticamente.
2. O atalho **Revisar estoque** na administração abre `/admin/laboratory/item/` com o filtro **Em estoque**. A lista apresenta a categoria, o nível, a situação do reparo, um trecho do laudo e o preço sugerido.
3. A ação **Revisar publicação** abre o formulário do item. O administrador confere as fotos privadas, aprova a descrição e o resumo público e confirma o preço sugerido ou justifica um preço diferente. A primeira linha da descrição aparece como nome no catálogo.
4. A ação **Definir preço e publicar no catálogo** da lista também abre esse formulário ao selecionar um único item.

## 2. Regras aplicadas

| Regra                                                                                                                      | Onde é garantida                                                               |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A publicação exige perfil `ADMIN`, acesso ao Django Admin e permissão para alterar itens                                   | `ItemAdmin.get_actions`, `ItemAdmin.publish_item_view` e `Item._check_business_rules` |
| Apenas usuários com perfil `ADMIN` gerenciam valores de referência                                                         | `CategoryAdmin` e `ReferenceValueInline`                                      |
| Valores de referência anteriores não são alterados nem excluídos (versionamento por `valid_from`)                          | `ReferenceValueInline` (`has_change_permission = False`, `can_delete = False`) |
| Apenas itens com status **Em estoque** (`IN_STOCK`) podem ser publicados                                                   | `ITEM_TRANSITIONS` em `laboratory.models`                                      |
| Itens nível D ou em reparo não podem ser publicados                                                                        | `ITEM_TRANSITIONS` e constraints do banco                                      |
| A doação do item precisa ter laudo técnico (`TechnicalReport`) registrado                                                  | `Item._check_business_rules`                                                   |
| Dispositivos de armazenamento (`requires_data_wipe=True`) exigem apagamento de dados registrado antes da publicação (RN13) | `Item._check_business_rules`                                                   |
| Preço de venda diferente do preço sugerido exige justificativa registrada no histórico de status (UC03)                    | `Item._check_business_rules` e `ItemStatusHistory`                             |

## 3. Como testar

```bash
docker compose exec api python manage.py test laboratory catalog
```

No navegador, rode `docker compose exec api python manage.py seed_dev`, acesse `http://localhost:8000/admin/` com `admin@example.com` (senha `rehard-dev-123`) e publique o item nível B que está **Em estoque**.
