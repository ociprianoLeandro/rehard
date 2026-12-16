# Cenários negativos (RH-13)

Mapa dos cenários negativos exigidos pela RH-13 e dos testes automatizados que os validam. Os testes são do Django (`python manage.py test`) e rodam contra o PostgreSQL, porque várias travas (`select_for_update`, constraints, trigger do extrato) só existem no banco real.

## Como executar

```bash
docker compose up -d db
docker compose run --rm api python manage.py test                       # tudo
docker compose run --rm api python manage.py test core.test_negative_scenarios -v 2
```

## Estado da validação

| Situação | Detalhe |
|---|---|
| Testes novos (`core/test_negative_scenarios.py`) | Escritos e com sintaxe verificada, **mas não executados** na sessão em que foram criados (sem Django, PostgreSQL ou rede no ambiente). Rodar antes do merge e registrar o resultado abaixo. |
| Testes já existentes | Não reexecutados neste levantamento. O CI (`python manage.py test`) é a fonte do resultado. |
| Resultado da execução | _A preencher: 05/12/2026, 934d554, 10 testes, 0 falhas._ |

## Matriz

| Cenário | Testes | Situação |
|---|---|---|
| **Status inválido** | `core/test_negative_scenarios.py`: `DonationTransitionMatrixTests`, `ItemTransitionMatrixTests`, `OrderCancelMatrixTests` testam **todas** as transições fora da tabela (doação 31, item 40, cancelamento de pedido 3), conferindo o código `invalid_transition`/`not_pending`, o status intacto e o histórico sem linha nova. Casos de API: `laboratory/test_triage.py::test_transicoes_invalidas_retornam_erro_sem_alterar`, `test_doacao_cancelada_nao_e_recebida`; `orders/test_checkout.py::test_pedido_pago_nao_e_cancelado`; `orders/test_services.py::test_pedido_expirado_nao_pode_ser_cancelado_pela_api`; filtros com status desconhecido devolvem 400 (`donations/test_tracking.py`, `laboratory/tests.py::test_filtro_de_status_invalido_retorna_400`). | Coberto (matrizes novas) |
| **Usuário sem permissão** | `core/test_authorization.py`: `AnonymousAccessTests` varre todas as rotas `api/` não públicas; `LaboratoryRoleTests` nega o laboratório a usuário comum e a administrador (exceto a foto de item). Também: `laboratory/test_triage.py::test_somente_tecnico_acessa_a_triagem`, `laboratory/tests.py::test_tecnico_nao_acessa_nem_executa_acao_de_publicacao`, `test_publicacao_exige_perfil_admin_no_dominio`, `orders/test_checkout.py::OwnershipTests` (pedido alheio dá 404), `accounts/tests.py` (cadastro ignora `role`). | Coberto |
| **Fotos privadas** | `core/test_authorization.py::PrivateFilesTests` (sem URL pública, fora de `MEDIA_ROOT`, `/media/` e `/private_media/` dão 404); `donations/tests.py::test_fotos_acessiveis_apenas_ao_doador` (anônimo 403, outro doador 404) e `test_foto_legada_usa_a_mesma_autorizacao`; `laboratory/test_triage.py::test_foto_do_item_para_tecnico_e_administrador` (doador 403); `laboratory/test_catalog.py::CatalogPhotoTests` (item não publicado ou vendido dá 404). As respostas só trazem a rota da API, nunca o caminho em disco (igualdade exata do JSON em `donations/test_tracking.py` e `laboratory/test_catalog.py`). | Coberto |
| **Pontos insuficientes** | `orders/test_checkout.py::test_pontos_alem_do_saldo_sao_recusados`, `orders/test_services.py::DiscountLimitTests`; `wallet/test_transactions.py::test_debito_recusado_por_saldo_nao_deixa_rastro`, `test_debito_usa_exatamente_o_saldo_disponivel`. | Coberto |
| **Compra concorrente** | `orders/test_checkout.py::ConcurrentReservationTests::test_apenas_um_comprador_reserva`; `orders/test_concurrency.py` (mesmo comprador em dois itens, duplo clique); `wallet/test_transactions.py::ConcurrentWalletTests` (débitos simultâneos nunca deixam saldo negativo; conclusões simultâneas da triagem creditam uma vez). Usam `TransactionTestCase` com uma conexão por thread (`core/concurrency.py`). | Coberto |
| **Webhook duplicado** | **Não validável**: não há webhook (RH-12, ver [`limitacoes-conhecidas.md`](limitacoes-conhecidas.md), item 1). Cobertas apenas as travas do banco que o sustentarão: `orders/tests.py::PaymentConstraintTests` (mesma cobrança e segunda confirmação recusadas), `OrderConstraintTests::test_item_vendido_uma_unica_vez`, `wallet/test_transactions.py::test_um_pedido_nunca_debita_duas_vezes` e `core/test_negative_scenarios.py::PaidRecordsRequireDateTests`. | **Pendente da RH-12** |

## Quando a RH-12 for integrada

Acrescentar um teste de API que envie o mesmo payload de confirmação duas vezes e verifique: as duas respostas bem-sucedidas, um único `Payment` confirmado, pedido `PAID` uma vez, item `SOLD` uma vez e um único débito no extrato (`one_debit_per_order`). Acrescentar também o caso de pagamento confirmado depois da expiração da reserva (`docs/pedidos-reserva.md`, seção 6) e o de pontos que deixaram de estar disponíveis entre a reserva e o pagamento.
