# Triagem no laboratório (RH-06)

Recebimento físico, laudo técnico, cadastro de itens e conclusão da triagem (RF09, RF10, RF11; RN03, RN05, RN13, RN14, RN15; UC02; seção 6.3). O modelo de dados está em [`modelo-dados.md`](modelo-dados.md) e o crédito de pontos em [`carteira-pontos.md`](carteira-pontos.md).

## 1. Fluxo

```
Cadastrada ──receive──▶ Recebida ──start-triage──▶ Em triagem ──complete──▶ Concluída / Reciclada
                                                     │
                                                     ├─ laudo (report)
                                                     └─ itens (items), corrigíveis e removíveis até a conclusão
```

1. O equipamento chega ao laboratório: o técnico registra o **recebimento**. A partir daí a propriedade é do reHard e a doação não pode mais ser cancelada (RN03, RN04).
2. O técnico **inicia a triagem**, escreve o **laudo** do equipamento e registra cada **item** aproveitável com categoria, descrição, fotos e nível A–D.
3. Ao **concluir**, numa única transação:
   - cada item vai para o destino do seu nível: A/B → Em estoque, C → Em reparo, D → Reciclado, com registro de reciclagem;
   - as partes descritas no laudo como enviadas à reciclagem ganham um registro de reciclagem da doação (RF13);
   - a doação vira **Concluída** (algum item A, B ou C) ou **Reciclada** (nenhum), e os pontos são creditados ao doador por `wallet.services.complete_triage()`.

   Se qualquer passo falhar, nada é gravado.

## 2. API

Rotas em `/api/laboratory/`, todas exclusivas do técnico (`IsTechnician`). Usuário comum e administrador recebem 403. As operações de escrita exigem sessão e token CSRF.

| Método e rota | O que faz |
| --- | --- |
| `GET categories/` | Categorias ativas, com `requires_data_wipe` |
| `GET donations/` | Fila paginada, da doação mais antiga para a mais nova. Sem filtro, mostra Cadastrada, Recebida e Em triagem; `?status=` filtra por qualquer status |
| `GET donations/<id>/` | Dados do doador, condição declarada, fotos, histórico, laudo e itens |
| `GET donations/<id>/photos/<foto>/` | Foto enviada pelo doador |
| `POST donations/<id>/receive/` | Cadastrada → Recebida (RF09) |
| `POST donations/<id>/start-triage/` | Recebida → Em triagem |
| `PUT donations/<id>/report/` | Cria (201) ou atualiza (200) o laudo: `description` e `recycled_parts_notes` (RF10) |
| `POST donations/<id>/items/` | Multipart: `category`, `description`, `condition_level`, `photos` (1 a 5) e `data_wipe_notes` opcional (RF11) |
| `PATCH donations/<id>/items/<item>/` | JSON: corrige categoria, descrição, nível ou registra o apagamento de dados |
| `DELETE donations/<id>/items/<item>/` | Apaga um item registrado por engano, com fotos e histórico; só com a doação em triagem e o item Identificado. A resposta traz a doação atualizada |
| `POST donations/<id>/complete/` | Conclui a triagem; a resposta traz `credited_points` |
| `GET items/<item>/photos/<foto>/` | Foto do item; liberada também ao administrador, para a precificação (RH-09) |

Erros de regra respondem 400 com `{"detail": [...]}` ou com o campo inválido, sem alterar o banco.

## 3. Regras

| Regra | Onde |
| --- | --- |
| Só o técnico registra recebimento, laudo, itens e nível (RN15) | `IsTechnician` em todas as views |
| O nível é sempre informado pelo técnico; a condição declarada pelo doador é só exibida (RN05) | `condition_level` obrigatório no cadastro do item |
| Preço sugerido = referência vigente da categoria × percentual do nível (RN06), recalculado quando o nível ou a categoria mudam | `laboratory.triage.suggested_price_for` |
| Laudo e itens só podem ser criados ou alterados com a doação Em triagem; itens só enquanto estão Identificados | `triage_views` |
| Concluir exige laudo e ao menos um item ou a descrição das partes recicladas | `laboratory.triage.triage_problems` |
| Item de armazenamento nível D precisa do apagamento de dados registrado antes da conclusão (RN13) | `triage_problems` e `Item.change_status` |
| Conclusão repetida não credita de novo | doação final recusada na view; `complete_triage` e a constraint `one_credit_per_donation` |
| Recebimento e cancelamento simultâneos não se sobrepõem | `Donation.change_status` bloqueia a linha (`SELECT ... FOR UPDATE`) |

## 4. Decisões

| # | Decisão | Motivo |
| --- | --- | --- |
| 1 | O item fica **Identificado** durante a triagem e só vai para o destino na conclusão | O técnico pode corrigir o nível antes de concluir, e itens de triagem incompleta não aparecem no estoque. Segue o UC02, passos 7 e 8, e o histórico mostra as duas etapas (decisão 7 de `modelo-dados.md`) |
| 2 | Apagamento de dados é obrigatório na triagem só para armazenamento nível D | É o único caso em que o item sai do laboratório na conclusão (reciclagem). Para A, B e C o registro pode ser feito depois, antes da publicação (RN13) |
| 3 | O item exige de 1 a 5 fotos (JPG, PNG ou WebP, até 5 MiB) | RF11; mesmas regras das fotos de doação |
| 4 | Fotos de itens ficam no armazenamento privado (`DONATION_PHOTO_ROOT`), servidas só pela API | A RH-10 define como exibi-las no catálogo |
| 5 | Item registrado por engano pode ser apagado enquanto a triagem está aberta; depois da conclusão, nada é apagado | Decisão da equipe (15/12): antes da conclusão o item é rascunho, sem destino nem pontos. Apagar de verdade, sem deixar registro, foi preferido a um status de descarte. Após a conclusão vale o histórico protegido (auditoria) |
| 6 | O técnico declara **Nenhum item aproveitável** na tela; a conclusão exige as partes enviadas à reciclagem no laudo | Torna explícito o caminho que já existia (doação Reciclada, só pontos base). A regra continua no backend: sem item e sem partes descritas, a conclusão é recusada |
| 7 | As rotas ficam em `triage_views.py`, `triage_serializers.py` e `triage_urls.py` | Evita conflito com a API de reparo e reciclagem da RH-07, que usa `views.py` e `urls.py` do mesmo app |

## 5. Interface

- `/painel/laboratorio/triagem/`: fila com filtros por status.
- `/painel/laboratorio/triagem/<id>/`: dados e fotos do doador, laudo, itens (cadastro, correção e remoção), escolha entre **Há itens aproveitáveis** e **Nenhum item aproveitável**, ação da etapa atual e linha do tempo com o autor de cada mudança.
- O painel mostra o atalho **Fila de triagem** apenas para técnicos. As telas também verificam a função, mas a proteção real é a da API.

## 6. Como testar

```bash
docker compose exec api python manage.py test laboratory.test_triage
```

No navegador, entre com um técnico (o `seed_dev` cria `tecnico@example.com`, senha `rehard-dev-123`), abra **Fila de triagem** no painel e siga o fluxo de uma doação Cadastrada até a conclusão.
