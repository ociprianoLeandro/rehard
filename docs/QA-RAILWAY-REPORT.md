# Relatório de homologação Railway — 12/12/2026

**Ambiente acadêmico com dados fictícios. Não utilizar para pagamentos ou doações reais.**

- URL: https://rehard-lab.up.railway.app/
- Projeto: [Railway reHard](https://railway.com/project/1c5cff4d-0f73-47bd-8aec-f8b470fed7a1)
- Código homologado: `c2e5d51817abb8890bb2d1b64219a347e0ddbbed`, PR #59 integrado à develop; [CI aprovada](https://github.com/ociprianoLeandro/rehard/actions/runs/48998308275).
- Três serviços, uma réplica por serviço, um volume PostgreSQL e bucket S3 privado. Nenhuma contratação de plano pago.
- Backend: deploy `2917d8c7-2542-4f7b-870f-aa92867b5be1` com healthcheck aprovado, migrations e agendador funcionando.
- Frontend: deploy `6b7b3048-a589-4bd6-b9b1-5c37e231d321` aprovado.

## Evidências de execução

Testes HTTP executados a partir de uma tarefa temporária no próprio ambiente Railway. Não equivalem a um teste de navegador realizado por usuários externos.

| Verificação | Resultado |
| --- | --- |
| Home, API health/ready, catálogo, Django Admin e CSS | HTTP 200 |
| Login, logout, CSRF e cookie de sessão Secure | Aprovado |
| Armazenamento de fotos de doações e itens | Escrita, leitura e exclusão no bucket S3 aprovadas |
| Webhook Asaas sem autenticação | HTTP 403 |
| Catálogo vazio, 60 requisições sequenciais | p95 57 ms |
| Catálogo com um item, 40 requisições, até quatro concorrentes | p95 227 ms |
| Cadastro de doação fictícia com fotografia | HTTP 201 |
| Foto privada do doador e acesso do técnico | HTTP 200 |
| Outro usuário e visitante tentando obter foto privada | HTTP 404 e 403 |
| Recebimento, laudo, triagem e criação de item | Aprovado |
| Crédito de pontos e bloqueio da conclusão duplicada | 400 pontos, segunda tentativa HTTP 400 |
| Publicação pelo administrador e foto do item público | Aprovado; laudo interno não divulgado |
| Reserva com pontos e bloqueio de segunda reserva do item | HTTP 201 e 400 |
| Cancelamento e liberação de reserva | Aprovado |
| Expiração após simulação de prazo vencido | Aprovado; saldo preservado |

Logs das verificações: backend `a18b0e97-389e-49a8-b98a-022a1deced96` (infraestrutura) e `a4aa23d4-14df-4aa7-b5c3-e6849f927949` (fluxo). Dados fictícios: doação #1, item #1 e pedidos #1 (cancelado) e #2 (expirado).

A remoção do volume redundante do backend interrompeu o serviço temporariamente. O teste pré-deploy de leitura pública sofreu timeout; o comando temporário foi retirado e o backend voltou a passar no healthcheck. PostgreSQL e bucket S3 foram preservados. A persistência foi confirmada em nova tarefa em 12/12/2026: registros anteriores e arquivos JPEG do bucket permaneceram acessíveis. A restauração isolada foi posteriormente registrada pelo Luiz no PR #67.

## Contas de demonstração

Foram criadas contas exclusivamente fictícias, sem senhas no Git:

| Perfil | E-mail |
| --- | --- |
| Administrador | demo-admin@rehard.example |
| Técnico | demo-tecnico@rehard.example |
| Doador | demo-doador@rehard.example |
| Comprador | demo-comprador@rehard.example |

As senhas iniciais individuais estão nas variáveis privadas do backend, com prefixo REHARD_DEMO_. O responsável deve trocar as senhas e excluir as variáveis temporárias após recuperá-las. Não compartilhar conta administrativa com visitantes.

## Pendências e limites

- Pagamento Sandbox e recebimento tardio homologados; estorno/conciliação operacional continua manual.
- Realizar validação com usuários representativos (80% concluem doação em até três minutos), incluindo acesso externo, dispositivos reais e latência de rede.
- Backup e restauração isolada registrados pelo autor no PR #67; persistência após redeploy verificada. Disponibilidade de 99% exige monitoramento pelo período definido.
- As medições de desempenho são de uma amostra acadêmica pequena, não uma certificação de capacidade ou SLA.
- A gratuidade depende dos créditos disponíveis; suspensões podem interromper o agendador. Não contratar plano pago sem autorização.
- RH-12: critérios técnicos do Sandbox atendidos; RH-13 e RH-14 ainda dependem da usabilidade com pessoas reais, revisão da equipe e validação final antes da release. A recuperação protegida foi registrada no PR #67.

## Homologação real do Asaas Sandbox — 12/12/2026

Conta Sandbox autenticada, cliente fictício cadastrado e webhook PAYMENT_RECEIVED provisionado pela API, com token privado e URL HTTPS. Não houve movimentação de dinheiro real.

| Cenário | Evidência |
| --- | --- |
| Pedido #3, item #1 | Cobrança de R$ 340,00 no Sandbox; QR e copia e cola recuperados na mesma cobrança após indisponibilidade inicial |
| Confirmação pelo provedor | Endpoint de simulação Sandbox, status remoto RECEIVED; webhook entregue automaticamente; pagamento local CONFIRMED, pedido PAID e item SOLD |
| Repetição do QR | Mesmo identificador remoto; uma cobrança local |
| Reenvio de evento real | Resposta duplicate; somente uma movimentação de débito de 100 pontos |
| Pedido #4, item #2 | Cobrança Sandbox de R$ 340,00 após expiração simulada; status remoto RECEIVED e pagamento CONFIRMED, mas pedido EXPIRED, item LISTED e nenhum débito |
| Reenvio tardio | Resposta duplicate, sem mudança indevida de estoque ou carteira |
| Persistência | Doação, item, pedidos anteriores e fotos privadas S3 lidos após redeploy e remoção do volume local |

Logs de Railway: `0cfc8161-b4d1-4633-b8e6-1c4118b20287` (pagamento e duplicidade), `7bfccd29-ec87-415a-ac2b-aaa0a3f4c907` (pagamento tardio), `65dc05be-33fb-400d-aa96-b0d2000c29c9` (persistência e primeira cobrança). O QR não estava imediatamente disponível na primeira tentativa; a repetição recuperou a cobrança existente. O modelo Payment armazena identificador do provedor, valor, estados e QR, não dados bancários do comprador.

A expiração foi acelerada somente no pedido de teste alterando seu prazo e executando o serviço de expiração. A conciliação de recebimento tardio continua manual; não foi realizado estorno nem simulado dinheiro em produção. O teste não certifica a operação comercial.

## Migração de domínio — 12/12/2026

O Railway confirmou a renomeação para https://rehard-lab.up.railway.app/. O backend aceita a nova origem e a rota pública de webhook rejeitou chamada sem token com HTTP 403. O responsável informou ter atualizado o endereço no painel Asaas Sandbox. A entrega autenticada de um novo evento real no domínio atual ainda precisa ser comprovada (#62). A homologação Pix anterior ocorreu no endereço antigo.

## Recuperação e revisão — 12/12/2026

O [PR #67](https://github.com/ociprianoLeandro/rehard/pull/67) foi revisado, aprovado e integrado à develop. O responsável documentou exportação criptografada e restauração isolada: 25 tabelas, 222 linhas, 38 chaves estrangeiras, 1 gatilho, 2 carteiras, 3 movimentações e 6 fotos com hash correspondente. A evidência é do autor, não uma nova execução nesta revisão. Consulte [backup-railway.md](backup-railway.md).

O #66 foi integrado, porém a revisão apontou que a listagem do Asaas pode permanecer vazia após uma tentativa ambígua. O #68 propõe intenção persistente e regressões; a #62 foi reaberta. Não liberar nova versão financeira antes da correção validada e da confirmação real do webhook no domínio atual.
